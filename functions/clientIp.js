function getClientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  const first = Array.isArray(xf) ? xf[0] : String(xf || '').split(',')[0];
  return (first || req.ip || req.socket?.remoteAddress || '').trim().slice(0, 128);
}

module.exports = { getClientIp };
