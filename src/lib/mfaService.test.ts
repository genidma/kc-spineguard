import { beforeEach, describe, expect, it, vi } from 'vitest';

const makeUser = (
  claims: Record<string, unknown>,
  opts?: { failRefresh?: boolean; failCached?: boolean; cachedClaims?: Record<string, unknown> },
) => {
  return {
    uid: 'u1',
    getIdToken: vi.fn(async () => 'token'),
    getIdTokenResult: vi.fn(async (forceRefresh?: boolean) => {
      if (forceRefresh && opts?.failRefresh) throw new Error('offline');
      if (!forceRefresh && opts?.failCached) throw new Error('no cached token');
      return { claims: !forceRefresh && opts?.cachedClaims ? opts.cachedClaims : claims };
    }),
  } as any;
};

describe('mfaService.checkSessionMfaState', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    // @ts-ignore
    global.fetch = vi.fn();
  });

  it('refreshes token claims online and allows when signed claims say MFA disabled', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ mfaEnabled: false, auth_time: 100 });
    const res = await checkSessionMfaState(user);
    expect(user.getIdTokenResult).toHaveBeenCalledWith(true);
    expect(res).toEqual({ enabled: false, verified: true, offline: false, authTime: 100 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('falls back to cached claims offline and allows when MFA disabled', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ mfaEnabled: false, auth_time: 100 }, { failRefresh: true });
    const res = await checkSessionMfaState(user);
    expect(user.getIdTokenResult).toHaveBeenNthCalledWith(1, true);
    expect(user.getIdTokenResult).toHaveBeenNthCalledWith(2, false);
    expect(res).toEqual({ enabled: false, verified: true, offline: false, authTime: 100 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('allows offline when cached signed claims prove verified session for current auth_time', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ mfaEnabled: true, auth_time: 100, mfaAuthTimes: [100, 90] }, { failRefresh: true });
    const res = await checkSessionMfaState(user);
    expect(res).toEqual({ enabled: true, verified: true, offline: false, authTime: 100 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails closed when MFA enabled claim has no matching auth_time (online or offline)', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ mfaEnabled: true, auth_time: 200, mfaAuthTimes: [100] }, { failRefresh: true });
    const res = await checkSessionMfaState(user);
    expect(res).toEqual({ enabled: true, verified: false, offline: false, authTime: 200 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('calls server when MFA claim is unknown and refreshes token when claimsUpdated is true', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ auth_time: 100 });
    (global.fetch as any).mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ enabled: false, verified: true, claimsUpdated: true }),
    });
    const res = await checkSessionMfaState(user);
    expect(global.fetch).toHaveBeenCalledWith('/api/mfa/status', expect.objectContaining({ method: 'GET' }));
    expect(user.getIdToken).toHaveBeenCalledWith(true);
    expect(res.enabled).toBe(false);
    expect(res.verified).toBe(true);
    expect(res.claimsUpdated).toBe(true);
  });

  it('uses only refreshed token claim (not raw server verified flag) when claim was unknown and MFA enabled', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ auth_time: 100 });
    (global.fetch as any).mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ enabled: true, verified: true, claimsUpdated: true }),
    });
    const res = await checkSessionMfaState(user);
    expect(res.enabled).toBe(true);
    expect(res.verified).toBe(false);
    expect(res.claimsUpdated).toBe(true);
  });

  it('fails closed when server is unreachable and claims are unknown', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ auth_time: 100 });
    (global.fetch as any).mockRejectedValue(new Error('offline'));
    const res = await checkSessionMfaState(user);
    expect(res).toEqual({ enabled: true, verified: false, offline: true, authTime: 100 });
  });

  it('fails closed when both refresh and cached token reads fail', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({}, { failRefresh: true, failCached: true });
    const res = await checkSessionMfaState(user);
    expect(res).toEqual({ enabled: true, verified: false, offline: true, authTime: null });
  });
});
