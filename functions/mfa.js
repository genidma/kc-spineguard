const express = require('express');
const rateLimit = require('express-rate-limit');
const admin = require('firebase-admin');
const { getClientIp } = require('./clientIp');
const {
  generateSecret,
  generateBackupCodes,
  hashBackupCode,
  verifyTOTP,
  redeemBackupCode,
} = require('./totp');

const db = () => admin.firestore();
const auth = () => admin.auth();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_AUTH_TIMES = 10;
const PENDING_ENROLLMENT_TTL_MS = 30 * 60 * 1000;

function nowMs() {
  return Date.now();
}

function asString(v) {
  return typeof v === 'string' ? v : '';
}

function getAuthTime(decoded) {
  // Firebase decoded token auth_time is seconds since epoch.
  const t = Number(decoded?.auth_time);
  return Number.isFinite(t) ? t : null;
}

function normalizeAuthTimes(list) {
  const arr = Array.isArray(list) ? list : [];
  const cleaned = arr.map((n) => Number(n)).filter((n) => Number.isFinite(n));
  const uniq = Array.from(new Set(cleaned));
  uniq.sort((a, b) => b - a);
  return uniq.slice(0, MAX_AUTH_TIMES);
}

function hasVerifiedSession(claims, authTime) {
  if (!claims || claims.mfaEnabled !== true) return false;
  if (!Number.isFinite(authTime)) return false;
  const times = Array.isArray(claims.mfaAuthTimes) ? claims.mfaAuthTimes : [];
  return times.map((n) => Number(n)).includes(Number(authTime));
}

function secretDocRef(uid) {
  return db().collection('user_mfa_secrets').doc(uid);
}
function userDocRef(uid) {
  return db().collection('users').doc(uid);
}

async function getDecoded(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    const err = new Error('Unauthorized');
    err.status = 401;
    throw err;
  }
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken) {
    const err = new Error('Unauthorized');
    err.status = 401;
    throw err;
  }
  try {
    return await auth().verifyIdToken(idToken, true);
  } catch (e) {
    const err = new Error('Unauthorized');
    err.status = 401;
    throw err;
  }
}

function requireAuthMiddleware() {
  return async (req, res, next) => {
    try {
      req.user = await getDecoded(req);
      next();
    } catch (e) {
      res.status(e.status || 401).json({ error: 'Unauthorized' });
    }
  };
}

function sendError(res, e, fallback = 'Request failed') {
  const status = e?.status || 500;
  const message = status >= 500 ? fallback : (e?.message || fallback);
  if (status >= 500) console.error('[mfa]', e);
  res.status(status).json({ error: message });
}

async function readLegacyProfile(uid) {
  const snap = await userDocRef(uid).get();
  if (!snap.exists) return null;
  const d = snap.data() || {};
  const legacy = {
    mfaEnabled: d.mfaEnabled === true,
    mfaSecret: typeof d.mfaSecret === 'string' ? d.mfaSecret : '',
    mfaBackupCodes: Array.isArray(d.mfaBackupCodes) ? d.mfaBackupCodes.filter((x) => typeof x === 'string') : [],
  };
  if (!legacy.mfaEnabled && !legacy.mfaSecret && legacy.mfaBackupCodes.length === 0) return null;
  return legacy;
}

async function migrateLegacyToSecret(uid) {
  const legacy = await readLegacyProfile(uid);
  if (!legacy) return null;
  const ref = secretDocRef(uid);
  let migrated = null;
  await db().runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) {
      migrated = { id: existing.id, ...existing.data() };
      return;
    }
    const payload = {
      uid,
      enabled: legacy.mfaEnabled === true,
      secret: legacy.mfaSecret || '',
      backupCodeHashes: legacy.mfaBackupCodes || [],
      pendingSecret: '',
      failedAttempts: 0,
      lockoutUntilMs: 0,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      migratedFromLegacy: true,
    };
    tx.set(ref, payload, { merge: true });
    migrated = payload;
  });
  // Best-effort cleanup of legacy fields (do not fail migration if this fails).
  try {
    await userDocRef(uid).set({
      mfaEnabled: admin.firestore.FieldValue.delete(),
      mfaSecret: admin.firestore.FieldValue.delete(),
      mfaBackupCodes: admin.firestore.FieldValue.delete(),
      mfaMigratedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  } catch (e) {
    console.warn('[mfa] legacy cleanup failed', uid, e?.message || e);
  }
  return migrated;
}

async function ensureSecretDoc(uid) {
  const ref = secretDocRef(uid);
  const snap = await ref.get();
  if (snap.exists) return { ref, snap, data: snap.data() || {} };
  const migrated = await migrateLegacyToSecret(uid);
  if (migrated) {
    const snap2 = await ref.get();
    return { ref, snap: snap2, data: snap2.exists ? (snap2.data() || {}) : migrated };
  }
  return { ref, snap, data: null };
}

async function setUserMfaClaims(uid, { enabled, authTime, removeAuthTime = false, clearAll = false }) {
  const user = await auth().getUser(uid);
  const existing = user.customClaims || {};
  const next = { ...existing };

  if (clearAll || !enabled) {
    next.mfaEnabled = false;
    delete next.mfaAuthTimes;
  } else {
    next.mfaEnabled = true;
    let times = normalizeAuthTimes(existing.mfaAuthTimes);
    if (removeAuthTime) {
      if (Number.isFinite(authTime)) times = times.filter((t) => t !== Number(authTime));
    } else if (Number.isFinite(authTime)) {
      times = normalizeAuthTimes([Number(authTime), ...times]);
    }
    next.mfaAuthTimes = times;
  }

  // Preserve other claims.
  await auth().setCustomUserClaims(uid, next);
  return next;
}

async function getStatusPayload(uid, decoded) {
  const { data } = await ensureSecretDoc(uid);
  const enabled = data?.enabled === true;
  const claims = decoded;
  // Also consider claims on token; they may be stale but useful.
  const authTime = getAuthTime(decoded);
  const verified = enabled ? hasVerifiedSession(decoded, authTime) : true;
  return {
    enabled,
    verified,
    authTime,
    backupCodesRemaining: Array.isArray(data?.backupCodeHashes) ? data.backupCodeHashes.length : 0,
    hasPendingEnrollment: !!(data?.pendingSecret),
  };
}

function ensureEnabled(data) {
  if (!data || data.enabled !== true || !data.secret) {
    const err = new Error('MFA is not enabled');
    err.status = 400;
    throw err;
  }
}

function checkLockout(data) {
  const until = Number(data?.lockoutUntilMs || 0);
  if (until && until > nowMs()) {
    const err = new Error('Too many failed attempts. Try again later.');
    err.status = 429;
    err.retryAfterMs = until - nowMs();
    throw err;
  }
}

async function recordFailure(ref, data) {
  const failedAttempts = Number(data?.failedAttempts || 0) + 1;
  const updates = {
    failedAttempts,
    lastFailedAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
    updates.failedAttempts = 0;
    updates.lockoutUntilMs = nowMs() + LOCKOUT_MS;
  }
  await ref.set(updates, { merge: true });
}

async function clearFailures(ref) {
  await ref.set({
    failedAttempts: 0,
    lockoutUntilMs: 0,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

function buildApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  // Support both direct function paths and Firebase Hosting rewrite paths.
  app.use((req, _res, next) => {
    if (req.url.startsWith('/api/mfa')) req.url = req.url.slice('/api/mfa'.length) || '/';
    next();
  });

  app.use(requireAuthMiddleware());

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { trustProxy: false },
    keyGenerator: (req) => {
      // Per authenticated user (preferred), else by trusted client IP.
      return req.user?.uid || getClientIp(req) || 'unknown';
    },
  });
  app.use(limiter);

  app.get('/status', async (req, res) => {
    try {
      const uid = req.user.uid;
      // Ensure legacy migration happens so claims can be aligned.
      const { data } = await ensureSecretDoc(uid);
      const enabled = data?.enabled === true;
      const authTime = getAuthTime(req.user);

      // If enabled but claims missing/mismatched, don't mutate claims here except maybe initialize mfaEnabled.
      // Keep source of truth as secret doc + claims.
      let claimsUpdated = false;
      if (enabled && req.user.mfaEnabled !== true) {
        try {
          await setUserMfaClaims(uid, { enabled: true, authTime: NaN, removeAuthTime: false });
          claimsUpdated = true;
        } catch (e) {
          console.warn('[mfa] claim sync failed', e?.message || e);
        }
      }
      if (!enabled && req.user.mfaEnabled === true) {
        try {
          await setUserMfaClaims(uid, { enabled: false, clearAll: true });
          claimsUpdated = true;
        } catch {}
      }

      const payload = await getStatusPayload(uid, req.user);
      // Recompute verified against current token claims after possible no-op; claims update needs token refresh on client.
      payload.verified = enabled ? hasVerifiedSession(req.user, authTime) : true;
      payload.claimsMfaEnabled = req.user.mfaEnabled === true;
      payload.claimsUpdated = claimsUpdated;
      res.json(payload);
    } catch (e) {
      sendError(res, e, 'Could not get MFA status');
    }
  });

  app.post('/enroll/start', async (req, res) => {
    try {
      const uid = req.user.uid;
      const { ref, data } = await ensureSecretDoc(uid);
      if (data?.enabled === true) {
        return res.status(400).json({ error: 'MFA is already enabled' });
      }
      const secret = generateSecret(20);
      const now = nowMs();
      await ref.set({
        uid,
        enabled: false,
        pendingSecret: secret,
        pendingCreatedAtMs: now,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: data?.createdAt || admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      const email = req.user.email || 'user';
      const issuer = 'KC-SpineGuard';
      const otpauthUri = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
      res.json({ secret, otpauthUri });
    } catch (e) {
      sendError(res, e, 'Could not start MFA enrollment');
    }
  });

  app.post('/enroll/confirm', async (req, res) => {
    try {
      const uid = req.user.uid;
      const code = asString(req.body?.code).trim();
      if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Invalid code format' });

      const { ref } = await ensureSecretDoc(uid);
      let backupCodes = [];
      const outcome = await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? (snap.data() || {}) : {};
        if (data.enabled === true) return { outcome: 'already_enabled' };
        const until = Number(data?.lockoutUntilMs || 0);
        if (until && until > nowMs()) return { outcome: 'locked_out' };
        const pendingSecret = asString(data.pendingSecret);
        const pendingCreatedAtMs = Number(data?.pendingCreatedAtMs || 0);
        if (!pendingSecret) return { outcome: 'no_pending' };
        if (!pendingCreatedAtMs || (nowMs() - pendingCreatedAtMs) > PENDING_ENROLLMENT_TTL_MS) {
          tx.set(ref, {
            pendingSecret: admin.firestore.FieldValue.delete(),
            pendingCreatedAtMs: admin.firestore.FieldValue.delete(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
          return { outcome: 'expired' };
        }
        const ok = verifyTOTP(code, pendingSecret);
        if (!ok) {
          const failedAttempts = Number(data?.failedAttempts || 0) + 1;
          const updates = {
            failedAttempts,
            lastFailedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };
          if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
            updates.failedAttempts = 0;
            updates.lockoutUntilMs = nowMs() + LOCKOUT_MS;
          }
          tx.set(ref, updates, { merge: true });
          return { outcome: 'invalid' };
        }
        backupCodes = generateBackupCodes(8, 8);
        const backupCodeHashes = backupCodes.map((c) => hashBackupCode(c));
        tx.set(ref, {
          uid,
          enabled: true,
          secret: pendingSecret,
          pendingSecret: admin.firestore.FieldValue.delete(),
          pendingCreatedAtMs: admin.firestore.FieldValue.delete(),
          backupCodeHashes,
          failedAttempts: 0,
          lockoutUntilMs: 0,
          enrolledAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        return { outcome: 'ok' };
      });

      if (outcome.outcome === 'already_enabled') return res.status(400).json({ error: 'MFA is already enabled' });
      if (outcome.outcome === 'locked_out') return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
      if (outcome.outcome === 'no_pending') return res.status(400).json({ error: 'No MFA enrollment in progress' });
      if (outcome.outcome === 'expired') return res.status(400).json({ error: 'MFA enrollment expired. Start setup again.' });
      if (outcome.outcome === 'invalid') return res.status(401).json({ error: 'Invalid verification code' });

      await setUserMfaClaims(uid, { enabled: true, authTime: getAuthTime(req.user) });
      try {
        await userDocRef(uid).set({
          mfaEnabled: admin.firestore.FieldValue.delete(),
          mfaSecret: admin.firestore.FieldValue.delete(),
          mfaBackupCodes: admin.firestore.FieldValue.delete(),
          mfaMigratedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
      } catch {}

      res.json({ ok: true, enabled: true, backupCodes, backupCodesRemaining: backupCodes.length });
    } catch (e) {
      sendError(res, e, 'Could not enable MFA');
    }
  });

  app.post('/verify-totp', async (req, res) => {
    try {
      const uid = req.user.uid;
      const code = asString(req.body?.code).trim();
      if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Invalid code format' });
      const { ref } = await ensureSecretDoc(uid);

      const outcome = await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? (snap.data() || {}) : {};
        if (!data.enabled || !data.secret) return { outcome: 'not_enabled' };
        const until = Number(data?.lockoutUntilMs || 0);
        if (until && until > nowMs()) return { outcome: 'locked_out' };
        const ok = verifyTOTP(code, asString(data.secret));
        if (!ok) {
          const failedAttempts = Number(data?.failedAttempts || 0) + 1;
          const updates = { failedAttempts, lastFailedAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() };
          if (failedAttempts >= MAX_FAILED_ATTEMPTS) { updates.failedAttempts = 0; updates.lockoutUntilMs = nowMs() + LOCKOUT_MS; }
          tx.set(ref, updates, { merge: true });
          return { outcome: 'invalid' };
        }
        tx.set(ref, { failedAttempts: 0, lockoutUntilMs: 0, lastVerifiedAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
        return { outcome: 'ok' };
      });

      if (outcome.outcome === 'not_enabled') return res.status(400).json({ error: 'MFA is not enabled' });
      if (outcome.outcome === 'locked_out') return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
      if (outcome.outcome === 'invalid') return res.status(401).json({ error: 'Invalid verification code' });

      await setUserMfaClaims(uid, { enabled: true, authTime: getAuthTime(req.user) });
      res.json({ ok: true, verified: true });
    } catch (e) {
      sendError(res, e, 'Could not verify MFA code');
    }
  });

  app.post('/verify-backup', async (req, res) => {
    try {
      const uid = req.user.uid;
      const code = asString(req.body?.code);
      if (!code.trim()) return res.status(400).json({ error: 'Backup code is required' });
      const { ref } = await ensureSecretDoc(uid);

      let remainingCount = 0;
      const outcome = await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? (snap.data() || {}) : {};
        if (!data.enabled || !data.secret) return { outcome: 'not_enabled' };
        const until = Number(data?.lockoutUntilMs || 0);
        if (until && until > nowMs()) return { outcome: 'locked_out' };
        const hashes = Array.isArray(data.backupCodeHashes) ? data.backupCodeHashes : [];
        const redeemed = redeemBackupCode(code, hashes);
        if (!redeemed.ok) {
          const failedAttempts = Number(data?.failedAttempts || 0) + 1;
          const updates = { failedAttempts, lastFailedAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() };
          if (failedAttempts >= MAX_FAILED_ATTEMPTS) { updates.failedAttempts = 0; updates.lockoutUntilMs = nowMs() + LOCKOUT_MS; }
          tx.set(ref, updates, { merge: true });
          return { outcome: 'invalid' };
        }
        remainingCount = redeemed.remainingCount;
        tx.set(ref, {
          backupCodeHashes: redeemed.remainingHashes,
          failedAttempts: 0,
          lockoutUntilMs: 0,
          lastVerifiedAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          // Keep enabled true (#55). Do not touch secret.
        }, { merge: true });
        return { outcome: 'ok' };
      });

      if (outcome.outcome === 'not_enabled') return res.status(400).json({ error: 'MFA is not enabled' });
      if (outcome.outcome === 'locked_out') return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
      if (outcome.outcome === 'invalid') return res.status(401).json({ error: 'Invalid backup code' });

      await setUserMfaClaims(uid, { enabled: true, authTime: getAuthTime(req.user) });
      res.json({ ok: true, verified: true, mfaEnabled: true, remainingCount });
    } catch (e) {
      sendError(res, e, 'Could not verify backup code');
    }
  });

  app.post('/disable', async (req, res) => {
    try {
      const uid = req.user.uid;
      const code = asString(req.body?.code).trim();
      const isTotp = /^\d{6}$/.test(code);
      if (!code) return res.status(400).json({ error: 'Code is required' });
      const { ref } = await ensureSecretDoc(uid);

      const outcome = await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? (snap.data() || {}) : {};
        if (!data.enabled || !data.secret) return { outcome: 'not_enabled' };
        const until = Number(data?.lockoutUntilMs || 0);
        if (until && until > nowMs()) return { outcome: 'locked_out' };

        let ok = false;
        const nextHashes = Array.isArray(data.backupCodeHashes) ? data.backupCodeHashes : [];
        if (isTotp) {
          ok = verifyTOTP(code, asString(data.secret));
        } else {
          const redeemed = redeemBackupCode(code, nextHashes);
          ok = redeemed.ok;
        }
        if (!ok) {
          const failedAttempts = Number(data?.failedAttempts || 0) + 1;
          const updates = { failedAttempts, lastFailedAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() };
          if (failedAttempts >= MAX_FAILED_ATTEMPTS) { updates.failedAttempts = 0; updates.lockoutUntilMs = nowMs() + LOCKOUT_MS; }
          tx.set(ref, updates, { merge: true });
          return { outcome: 'invalid', isTotp };
        }

        tx.set(ref, {
          enabled: false,
          secret: admin.firestore.FieldValue.delete(),
          pendingSecret: admin.firestore.FieldValue.delete(),
          pendingCreatedAtMs: admin.firestore.FieldValue.delete(),
          backupCodeHashes: [],
          failedAttempts: 0,
          lockoutUntilMs: 0,
          disabledAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        return { outcome: 'ok' };
      });

      if (outcome.outcome === 'not_enabled') return res.status(400).json({ error: 'MFA is not enabled' });
      if (outcome.outcome === 'locked_out') return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
      if (outcome.outcome === 'invalid') return res.status(401).json({ error: outcome.isTotp ? 'Invalid verification code' : 'Invalid backup code' });

      await setUserMfaClaims(uid, { enabled: false, clearAll: true });
      try {
        await userDocRef(uid).set({
          mfaEnabled: admin.firestore.FieldValue.delete(),
          mfaSecret: admin.firestore.FieldValue.delete(),
          mfaBackupCodes: admin.firestore.FieldValue.delete(),
          mfaMigratedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
      } catch {}

      res.json({ ok: true, enabled: false });
    } catch (e) {
      sendError(res, e, 'Could not disable MFA');
    }
  });

  app.post('/logout', async (req, res) => {
    try {
      const uid = req.user.uid;
      const authTime = getAuthTime(req.user);
      // Only remove this session's auth_time; keep MFA enabled.
      const user = await auth().getUser(uid);
      const claims = user.customClaims || {};
      if (claims.mfaEnabled === true) {
        await setUserMfaClaims(uid, { enabled: true, authTime, removeAuthTime: true });
      }
      res.json({ ok: true });
    } catch (e) {
      // Best-effort endpoint; don't fail logout UX hard.
      console.warn('[mfa] logout failed', e?.message || e);
      res.json({ ok: true, warning: 'Server-side MFA logout was best-effort.' });
    }
  });

  return app;
}

module.exports = { buildApp };
