const readMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function validateAdminOrigin(value) {
  if (value === undefined) return undefined;

  const url = URL.parse(value);
  if (url?.origin === value && (
    url.protocol === "https:" || (url.protocol === "http:" && loopbackHosts.has(url.hostname))
  )) return value;

  throw new Error("ADMIN_ORIGIN debe ser un origen HTTPS exacto o HTTP local, sin barra final.");
}

export function requireAdminOrigin(allowedOrigin) {
  return (req, res, next) => {
    if (readMethods.has(req.method) || (allowedOrigin && req.get("Origin") === allowedOrigin)) {
      return next();
    }
    return res.status(403).json({
      error: { code: "ADMIN_ORIGIN_FORBIDDEN", message: "El origen de la solicitud no está permitido." },
    });
  };
}
