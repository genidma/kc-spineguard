import { beforeEach, describe, expect, it, vi } from 'vitest';

const makeUser = (claims: Record<string, unknown>, opts?: { failRefresh?: boolean }) => {
  return {
    uid: 'u1',
    getIdToken: vi.fn(async () => 'token'),
    getIdTokenResult: vi.fn(async (forceRefresh?: boolean) => {
      if (forceRefresh && opts?.failRefresh) throw new Error('offline');
      return { claims };
    }),
  } as any;
};

describe('mfaService.checkSessionMfaState', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    localStorage.clear();
    // @ts-ignore
    global.fetch = vi.fn();
  });

  it('allows when signed claims say MFA disabled', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ mfaEnabled: false, auth_time: 100 });
    const res = await checkSessionMfaState(user);
    expect(res).toEqual({ enabled: false, verified: true, offline: false, authTime: 100 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('allows offline when cached signed claims prove verified session', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ mfaEnabled: true, auth_time: 100, mfaAuthTimes: [100, 90] });
    // simulate offline by making server call impossible if it were called; it should not be called
    const res = await checkSessionMfaState(user);
    expect(res.enabled).toBe(true);
    expect(res.verified).toBe(true);
    expect(res.offline).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails closed when MFA enabled claim has no matching auth_time', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ mfaEnabled: true, auth_time: 200, mfaAuthTimes: [100] });
    const res = await checkSessionMfaState(user);
    expect(res).toEqual({ enabled: true, verified: false, offline: false, authTime: 200 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('calls server when MFA claim is unknown and returns enabled=false', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = makeUser({ auth_time: 100 });
    (global.fetch as any).mockResolvedValue({ ok: true, text: async () => JSON.stringify({ enabled: false, verified: true }) });
    const res = await checkSessionMfaState(user);
    expect(global.fetch).toHaveBeenCalled();
    expect(res.enabled).toBe(false);
    expect(res.verified).toBe(true);
  });

  it('fails closed when offline and claims cannot be read', async () => {
    const { checkSessionMfaState } = await import('./mfaService');
    const user = {
      uid: 'u1',
      getIdToken: vi.fn(async () => { throw new Error('offline'); }),
      getIdTokenResult: vi.fn(async () => { throw new Error('offline'); }),
    } as any;
    const res = await checkSessionMfaState(user);
    expect(res).toEqual({ enabled: true, verified: false, offline: true, authTime: null });
  });
});
