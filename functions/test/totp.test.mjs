import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  generateSecret,
  generateTOTP,
  verifyTOTP,
  hashBackupCode,
  generateBackupCodes,
  redeemBackupCode,
} = require('../totp.js');

test('generateSecret returns base32 string', () => {
  const s = generateSecret(20);
  assert.match(s, /^[A-Z2-7]+$/);
  assert.ok(s.length >= 16);
});

test('verifyTOTP accepts current code and rejects invalid code', () => {
  const secret = 'JBSWY3DPEHPK3PXP'; // known base32 test secret
  const now = 1700000000000;
  const code = generateTOTP(secret, now);
  assert.equal(code.length, 6);
  assert.equal(verifyTOTP(code, secret, 2, now), true);
  assert.equal(verifyTOTP('000000', secret, 2, now), false);
});

test('verifyTOTP accepts code within window', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const now = 1700000000000;
  const prev = generateTOTP(secret, now - 30000);
  assert.equal(verifyTOTP(prev, secret, 2, now), true);
});

test('generateBackupCodes returns formatted unique codes', () => {
  const codes = generateBackupCodes(8, 8);
  assert.equal(codes.length, 8);
  assert.ok(new Set(codes).size === 8);
  for (const c of codes) assert.match(c, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});

test('redeemBackupCode consumes only matching hash and normalizes input', async () => {
  const code = 'ABCD-1234';
  const h1 = hashBackupCode(code);
  const h2 = hashBackupCode('WXYZ-5678');
  const res = redeemBackupCode('abcd1234', [h1, h2]);
  assert.deepEqual(res, { ok: true, remainingHashes: [h2], remainingCount: 1 });
});

test('redeemBackupCode rejects invalid/empty', () => {
  const h1 = hashBackupCode('ABCD-1234');
  assert.deepEqual(redeemBackupCode('', [h1]), { ok: false });
  assert.deepEqual(redeemBackupCode('NOPE-0000', [h1]), { ok: false });
});
