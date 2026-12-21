import { describe, expect, it } from 'vitest';
import { buildMfaUpdatePayload, redeemBackupCode } from './mfa';
import { hashBackupCode } from './totp';

describe('redeemBackupCode', () => {
  it('removes only the matched backup code and keeps mfaEnabled true', async () => {
    const h1 = await hashBackupCode('ABCD-1234');
    const h2 = await hashBackupCode('WXYZ-5678');
    const stored = [h1, h2];

    const res = await redeemBackupCode('ABCD-1234', stored);
    expect(res).toEqual({
      ok: true,
      mfaEnabled: true,
      remainingHashes: [h2],
      remainingCount: 1,
    });
    // Original array must not be mutated
    expect(stored).toEqual([h1, h2]);
  });

  it('tolerates lowercase, surrounding whitespace, and omitted hyphen', async () => {
    const h1 = await hashBackupCode('ABCD-1234');
    const h2 = await hashBackupCode('WXYZ-5678');

    const res1 = await redeemBackupCode('  abcd-1234  ', [h1, h2]);
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.mfaEnabled).toBe(true);
      expect(res1.remainingHashes).toEqual([h2]);
      expect(res1.remainingCount).toBe(1);
    }

    const res2 = await redeemBackupCode('wxyz5678', [h1, h2]);
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.mfaEnabled).toBe(true);
      expect(res2.remainingHashes).toEqual([h1]);
      expect(res2.remainingCount).toBe(1);
    }
  });

  it('keeps mfaEnabled true even when redeeming the final remaining backup code', async () => {
    const hOnly = await hashBackupCode('LAST-9999');
    const res = await redeemBackupCode('LAST-9999', [hOnly]);
    expect(res).toEqual({
      ok: true,
      mfaEnabled: true,
      remainingHashes: [],
      remainingCount: 0,
    });
  });

  it('rejects invalid, empty, and already-consumed codes without mutating storedHashes', async () => {
    const h1 = await hashBackupCode('ABCD-1234');
    const stored = [h1];

    expect(await redeemBackupCode('', stored)).toEqual({ ok: false });
    expect(await redeemBackupCode('WRONG-0000', stored)).toEqual({ ok: false });
    expect(await redeemBackupCode('ABCD-1234', [])).toEqual({ ok: false });

    const first = await redeemBackupCode('ABCD-1234', stored);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(await redeemBackupCode('ABCD-1234', first.remainingHashes)).toEqual({ ok: false });
    }
    expect(stored).toEqual([h1]);
  });
});

describe('buildMfaUpdatePayload', () => {
  it('preserves mfaSecret when redeeming a backup code (secret omitted)', () => {
    const payload = buildMfaUpdatePayload(true, undefined, ['h2']);
    expect(payload).toEqual({ mfaEnabled: true, mfaBackupCodes: ['h2'] });
    expect('mfaSecret' in payload).toBe(false);
  });

  it('clears mfaSecret and mfaBackupCodes when disabling MFA intentionally', () => {
    expect(buildMfaUpdatePayload(false)).toEqual({
      mfaEnabled: false,
      mfaSecret: '',
      mfaBackupCodes: [],
    });
  });

  it('sets mfaEnabled, mfaSecret, and mfaBackupCodes when enabling MFA', () => {
    expect(buildMfaUpdatePayload(true, 'SECRET123', ['h1', 'h2'])).toEqual({
      mfaEnabled: true,
      mfaSecret: 'SECRET123',
      mfaBackupCodes: ['h1', 'h2'],
    });
  });
});
