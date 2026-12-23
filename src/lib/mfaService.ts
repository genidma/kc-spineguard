import type { User } from 'firebase/auth';

export type MfaSessionStatus = {
  enabled: boolean;
  verified: boolean;
  authTime?: number | null;
  backupCodesRemaining?: number;
  hasPendingEnrollment?: boolean;
  claimsMfaEnabled?: boolean;
};

type ApiError = Error & { status?: number; code?: string; data?: any };

const MFA_LAST_VERIFIED_AUTH_TIME_KEY = (uid: string) => `kc-spineguard-mfa-authTime-${uid}`;
const LEGACY_MFA_VERIFIED_KEY = (uid: string) => `mfa_verified_${uid}`;

function makeError(message: string, status?: number, data?: any): ApiError {
  const err = new Error(message) as ApiError;
  err.status = status;
  err.data = data;
  return err;
}

async function authedFetch<T>(user: User, path: string, init: RequestInit = {}, forceRefresh = false): Promise<T> {
  const token = await user.getIdToken(forceRefresh);
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg = (data && typeof data.error === 'string' && data.error) || `Request failed (${res.status})`;
    throw makeError(msg, res.status, data);
  }
  return (data ?? {}) as T;
}

function getCachedAuthTime(uid: string): number | null {
  try {
    const raw = localStorage.getItem(MFA_LAST_VERIFIED_AUTH_TIME_KEY(uid));
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function setCachedAuthTime(uid: string, authTime: number | null | undefined) {
  try {
    if (Number.isFinite(authTime)) localStorage.setItem(MFA_LAST_VERIFIED_AUTH_TIME_KEY(uid), String(authTime));
  } catch {
    // ignore
  }
}

export function clearLocalMfaState(uid?: string, opts?: { clearAuthTime?: boolean }) {
  const clearAuthTime = opts?.clearAuthTime === true;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith('mfa_verified_')) keys.push(k);
      if (clearAuthTime && k.startsWith('kc-spineguard-mfa-authTime-')) {
        if (!uid || k === MFA_LAST_VERIFIED_AUTH_TIME_KEY(uid)) keys.push(k);
      }
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function markMfaVerifiedLocally(uid: string, authTime?: number | null) {
  setCachedAuthTime(uid, authTime);
  try {
    // Remove legacy unsafe flag if present.
    localStorage.removeItem(LEGACY_MFA_VERIFIED_KEY(uid));
  } catch {
    // ignore
  }
}

async function getTokenAuthTime(user: User, forceRefresh: boolean): Promise<number | null> {
  const result = await user.getIdTokenResult(forceRefresh);
  const t = Number((result.claims as any)?.auth_time);
  return Number.isFinite(t) ? t : null;
}

export async function getMfaStatus(user: User, forceRefresh = false): Promise<MfaSessionStatus> {
  return authedFetch<MfaSessionStatus>(user, '/api/mfa/status', { method: 'GET' }, forceRefresh);
}

export async function startMfaEnrollment(user: User): Promise<{ secret: string; otpauthUri: string }> {
  return authedFetch(user, '/api/mfa/enroll/start', { method: 'POST', body: '{}' });
}

export async function confirmMfaEnrollment(user: User, code: string): Promise<{ ok: boolean; enabled: boolean; backupCodes: string[]; backupCodesRemaining: number }> {
  return authedFetch(user, '/api/mfa/enroll/confirm', { method: 'POST', body: JSON.stringify({ code }) });
}

export async function verifyMfaTotp(user: User, code: string): Promise<{ ok: boolean; verified: boolean }> {
  return authedFetch(user, '/api/mfa/verify-totp', { method: 'POST', body: JSON.stringify({ code }) });
}

export async function verifyMfaBackupCode(user: User, code: string): Promise<{ ok: boolean; verified: boolean; mfaEnabled: boolean; remainingCount: number }> {
  return authedFetch(user, '/api/mfa/verify-backup', { method: 'POST', body: JSON.stringify({ code }) });
}

export async function disableMfa(user: User, code: string): Promise<{ ok: boolean; enabled: boolean }> {
  return authedFetch(user, '/api/mfa/disable', { method: 'POST', body: JSON.stringify({ code }) });
}

export async function logoutMfaSession(user: User): Promise<void> {
  try {
    await authedFetch(user, '/api/mfa/logout', { method: 'POST', body: '{}' }, false);
  } catch {
    // best effort
  }
}

/**
 * Fail-closed session check.
 * - Online/normal: asks server (/api/mfa/status). Server is source of truth.
 * - If server unreachable/offline: fail closed (do not skip MFA gate).
 */
export async function checkSessionMfaState(user: User): Promise<{ enabled: boolean; verified: boolean; offline: boolean; authTime: number | null; backupCodesRemaining?: number }> {
  try {
    const status = await getMfaStatus(user, false);
    const authTime = await getTokenAuthTime(user, false).catch(() => null);
    if (status.enabled && status.verified) {
      markMfaVerifiedLocally(user.uid, authTime);
    } else {
      // Do not trust stale local marker when server says not verified.
      try { localStorage.removeItem(LEGACY_MFA_VERIFIED_KEY(user.uid)); } catch {}
    }
    return {
      enabled: !!status.enabled,
      verified: !!status.verified,
      offline: false,
      authTime,
      backupCodesRemaining: status.backupCodesRemaining,
    };
  } catch {
    // Fail closed: cannot confirm this session is MFA-verified.
    let authTime: number | null = null;
    try {
      authTime = await getTokenAuthTime(user, false); // cached token result; no network required
    } catch {
      authTime = null;
    }
    return {
      enabled: true, // unknown; assume protected
      verified: false,
      offline: true,
      authTime,
    };
  }
}

export async function refreshMfaClaims(user: User): Promise<number | null> {
  await user.getIdToken(true);
  return getTokenAuthTime(user, false);
}
