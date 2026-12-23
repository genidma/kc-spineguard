function getClientIp(req) {
  // With trust proxy configured on the Express app, req.ip is derived from the trusted proxy chain.
  // Fall back to socket address; never trust arbitrary leftmost XFF values directly.
  const ip = (req.ip || req.socket?.remoteAddress || '').toString().trim();
  // Normalize IPv6-mapped IPv4 ::ffff:127.0.0.1
  return ip.replace(/^::ffff:/i, '').slice(0, 128);
}

module.exports = { getClientIp };
