import { hashBackupCode } from './totp';

export type BackupRedemptionResult =
  | {
      ok: true;
      mfaEnabled: true;
      remainingHashes: string[];
      remainingCount: number;
    }
  | { ok: false };

/**
 * Verifies a one-time MFA backup code and returns the remaining hashes while
 * always keeping MFA enabled (`mfaEnabled: true`). Never mutates `storedHashes`.
 */
export async function redeemBackupCode(
  code: string,
  storedHashes: readonly string[],
  hasher: (c: string) => Promise<string> = hashBackupCode,
): Promise<BackupRedemptionResult> {
  const normalized = code.trim().toUpperCase();
  if (!normalized || storedHashes.length === 0) return { ok: false };

  let idx = storedHashes.indexOf(await hasher(normalized));
  if (idx === -1) {
    const compact = normalized.replace(/[\s-]/g, '');
    if (compact.length === 8) {
      const hyphenated = `${compact.slice(0, 4)}-${compact.slice(4)}`;
      if (hyphenated !== normalized) {
        idx = storedHashes.indexOf(await hasher(hyphenated));
      }
    }
  }

  if (idx === -1) return { ok: false };

  const remainingHashes = storedHashes.filter((_, i) => i !== idx);
  return {
    ok: true,
    mfaEnabled: true,
    remainingHashes,
    remainingCount: remainingHashes.length,
  };
}
