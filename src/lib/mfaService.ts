import type { User } from 'firebase/auth';

export type MfaSessionStatus = {
  enabled: boolean;
  verified: boolean;
  authTime?: number | null;
  backupCodesRemaining?: number;
  hasPendingEnrollment?: boolean;
  claimsMfaEnabled?: boolean;
  claimsUpdated?: boolean;
};

type ApiError = Error & { status?: number; code?: string; data?: any };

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

export function clearLocalMfaState(uid?: string) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith('mfa_verified_')) keys.push(k);
      if (k.startsWith('kc-spineguard-mfa-authTime-')) {
        if (!uid || k === `kc-spineguard-mfa-authTime-${uid}`) keys.push(k);
      }
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function markMfaVerifiedLocally(uid: string, _authTime?: number | null) {
  try {
    // Remove legacy unsafe flag if present.
    localStorage.removeItem(LEGACY_MFA_VERIFIED_KEY(uid));
  } catch {
    // ignore
  }
}

async function getTokenResultSafe(user: User, forceRefresh: boolean) {
  try {
    return await user.getIdTokenResult(forceRefresh);
  } catch (e) {
    if (forceRefresh) {
      return await user.getIdTokenResult(false);
    }
    throw e;
  }
}

function getAuthTimeFromClaims(claims: Record<string, unknown> | undefined): number | null {
  const t = Number((claims as any)?.auth_time);
  return Number.isFinite(t) ? t : null;
}

function hasVerifiedMfaClaim(claims: Record<string, unknown> | undefined, authTime: number | null): boolean {
  if ((claims as any)?.mfaEnabled !== true) return false;
  if (!Number.isFinite(authTime)) return false;
  const times = Array.isArray((claims as any)?.mfaAuthTimes) ? (claims as any).mfaAuthTimes : [];
  return times.map((n: unknown) => Number(n)).includes(Number(authTime));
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const token = await user.getIdToken(false);
    await fetch('/api/mfa/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: '{}',
      signal: controller.signal,
    });
  } catch {
    // best effort
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fail-closed session check.
 * - Uses signed Firebase ID token claims as source of truth for session verification.
 * - Calls server only when MFA claim state is unknown (legacy/migration) or to confirm verification after server-side updates.
 * - Offline: allow only when cached signed claims prove MFA not enabled or this auth_time is verified; otherwise fail closed.
 */
export async function checkSessionMfaState(user: User): Promise<{ enabled: boolean; verified: boolean; offline: boolean; authTime: number | null; backupCodesRemaining?: number; claimsUpdated?: boolean }> {
  let claims: Record<string, unknown> | undefined;
  let authTime: number | null = null;
  try {
    const result = await getTokenResultSafe(user, false);
    claims = result.claims as Record<string, unknown>;
    authTime = getAuthTimeFromClaims(claims);
  } catch {
    return { enabled: true, verified: false, offline: true, authTime: null };
  }

  const mfaEnabledClaim = (claims as any)?.mfaEnabled;
  if (mfaEnabledClaim === false) {
    return { enabled: false, verified: true, offline: false, authTime };
  }
  if (mfaEnabledClaim === true) {
    const verified = hasVerifiedMfaClaim(claims, authTime);
    return { enabled: true, verified, offline: false, authTime };
  }

  // Claim missing/unknown: ask server (handles legacy migration / claim sync).
  try {
    const status = await getMfaStatus(user, false);
    if (status.enabled) {
      try {
        const refreshed = await user.getIdTokenResult(true);
        const refreshedClaims = refreshed.claims as Record<string, unknown>;
        const refreshedAuthTime = getAuthTimeFromClaims(refreshedClaims);
        const verified = hasVerifiedMfaClaim(refreshedClaims, refreshedAuthTime) || !!status.verified;
        return { enabled: true, verified, offline: false, authTime: refreshedAuthTime, backupCodesRemaining: status.backupCodesRemaining, claimsUpdated: true };
      } catch {
        // Could not refresh claims; fail closed for enabled MFA.
        return { enabled: true, verified: false, offline: true, authTime, backupCodesRemaining: status.backupCodesRemaining };
      }
    }
    return { enabled: false, verified: true, offline: false, authTime, backupCodesRemaining: status.backupCodesRemaining, claimsUpdated: !!status.claimsUpdated };
  } catch {
    // Fail closed when server unavailable and claims unknown.
    return { enabled: true, verified: false, offline: true, authTime };
  }
}

export async function refreshMfaClaims(user: User): Promise<number | null> {
  await user.getIdToken(true);
  const result = await user.getIdTokenResult(false);
  return getAuthTimeFromClaims(result.claims as Record<string, unknown>);
}
