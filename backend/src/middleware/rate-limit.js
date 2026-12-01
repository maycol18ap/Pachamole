export function rateLimit(maxRequests, windowMs = 60_000) {
  const clients = new Map();
  let resetAt = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now >= resetAt) {
      clients.clear();
      resetAt = now + windowMs;
    }

    const client = req.ip ?? req.socket.remoteAddress;
    const count = clients.get(client) ?? 0;
    if (count >= maxRequests || (count === 0 && clients.size >= 10_000)) {
      res.set("Retry-After", String(Math.ceil((resetAt - now) / 1000)));
      return res.status(429).json({
        error: { code: "RATE_LIMITED", message: "Demasiadas solicitudes. Intenta nuevamente más tarde." },
      });
    }

    clients.set(client, count + 1);
    return next();
  };
}
