const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(str) {
  const clean = String(str || '').replace(/[\s-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function generateSecret(length = 20) {
  return base32Encode(crypto.randomBytes(length));
}

function hotp(secret, counter) {
  const key = base32Decode(secret);
  const buf = Buffer.alloc(8);
  const hi = Math.floor(counter / 0x100000000);
  const lo = counter >>> 0;
  buf.writeUInt32BE(hi, 0);
  buf.writeUInt32BE(lo, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

function generateTOTP(secret, time = Date.now(), step = 30) {
  const counter = Math.floor(time / 1000 / step);
  return hotp(secret, counter);
}

function verifyTOTP(token, secret, windowSteps = 2, time = Date.now(), step = 30) {
  const normalized = String(token || '').trim();
  if (!/^\d{6}$/.test(normalized)) return false;
  for (let i = -windowSteps; i <= windowSteps; i++) {
    if (generateTOTP(secret, time + i * step * 1000, step) === normalized) return true;
  }
  return false;
}

function normalizeBackupCode(code) {
  return String(code || '').trim().toUpperCase().replace(/[\s-]/g, '');
}

function formatBackupCode(normalized) {
  const compact = normalizeBackupCode(normalized);
  if (compact.length !== 8) return compact;
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

function hashBackupCode(code) {
  const formatted = formatBackupCode(normalizeBackupCode(code));
  return crypto.createHash('sha256').update(formatted, 'utf8').digest('hex');
}

function generateBackupCodes(count = 8, length = 8) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const codes = [];
  for (let c = 0; c < count; c++) {
    let raw = '';
    const bytes = crypto.randomBytes(length);
    for (let i = 0; i < length; i++) raw += chars[bytes[i] % chars.length];
    codes.push(formatBackupCode(raw));
  }
  return codes;
}

function constantTimeEqualHex(a, b) {
  const aa = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  if (aa.length !== bb.length || aa.length === 0) return false;
  return crypto.timingSafeEqual(aa, bb);
}

function redeemBackupCode(code, storedHashes) {
  const normalized = normalizeBackupCode(code);
  if (!normalized || !Array.isArray(storedHashes) || storedHashes.length === 0) {
    return { ok: false };
  }
  const formatted = formatBackupCode(normalized);
  const target = crypto.createHash('sha256').update(formatted, 'utf8').digest('hex');
  let idx = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    if (constantTimeEqualHex(storedHashes[i], target)) {
      idx = i;
      break;
    }
  }
  if (idx === -1) return { ok: false };
  const remainingHashes = storedHashes.filter((_, i) => i !== idx);
  return { ok: true, remainingHashes, remainingCount: remainingHashes.length };
}

module.exports = {
  base32Decode,
  base32Encode,
  generateSecret,
  generateTOTP,
  verifyTOTP,
  hashBackupCode,
  generateBackupCodes,
  normalizeBackupCode,
  formatBackupCode,
  redeemBackupCode,
};
