import { createHash, randomBytes } from "node:crypto";

const sessionCookie = "pachamole_admin_session";
const idleMs = 60 * 60 * 1000;
const lifetimeMs = 12 * idleMs;

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function readSessionToken(cookieHeader) {
  const values = cookieHeader?.split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith(`${sessionCookie}=`)) ?? [];
  if (values.length !== 1) return null;

  const token = values[0].slice(sessionCookie.length + 1);
  if (token.length !== 43 || Buffer.from(token, "base64url").toString("base64url") !== token) {
    return null;
  }
  return token;
}

function sessionCookieOptions(req, adminOrigin) {
  return {
    httpOnly: true,
    secure: req.secure || adminOrigin?.startsWith("https://") || req.app.get("env") === "production",
    sameSite: "lax",
    path: "/api/admin",
  };
}

function validSessionWhere(now) {
  return {
    revokedAt: null,
    expiresAt: { gt: now },
    lastActivityAt: { gt: new Date(now.getTime() - idleMs) },
    admin: { active: true },
  };
}

export function rejectAdminSession(res) {
  return res.status(401).json({
    error: { code: "ADMIN_SESSION_REQUIRED", message: "Se requiere una sesión administrativa válida." },
  });
}

export async function issueAdminSession(db, req, res, adminId, adminOrigin) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await db.adminSession.create({
    data: {
      tokenHash: hashSessionToken(token),
      adminId,
      expiresAt: new Date(now.getTime() + lifetimeMs),
      lastActivityAt: now,
    },
  });
  res.cookie(sessionCookie, token, { ...sessionCookieOptions(req, adminOrigin), maxAge: lifetimeMs });
}

export function requireAdminSession(db) {
  return async (req, res, next) => {
    const token = readSessionToken(req.get("Cookie"));
    if (!token) return rejectAdminSession(res);

    const tokenHash = hashSessionToken(token);
    const session = await findValidAdminSession(db, tokenHash);
    if (!session) return rejectAdminSession(res);

    req.adminSession = { adminId: session.adminId, tokenHash };
    return next();
  };
}

export async function findValidAdminSession(db, tokenHash) {
  const session = await db.adminSession.findUnique({
    where: { tokenHash, ...validSessionWhere(new Date()) },
    select: { adminId: true, expiresAt: true, lastActivityAt: true },
  });
  const now = Date.now();
  if (!session || session.expiresAt.getTime() <= now || session.lastActivityAt.getTime() <= now - idleMs) {
    return null;
  }
  return session;
}

// Call explicitly after an authorized panel action. Concurrent updates only move activity forward.
export function recordAdminActivity(db, { tokenHash }) {
  const now = new Date();
  const valid = validSessionWhere(now);
  return db.adminSession.updateMany({
    where: { tokenHash, ...valid, lastActivityAt: { ...valid.lastActivityAt, lt: now } },
    data: { lastActivityAt: now },
  });
}

export async function revokeAdminSession(db, req, res, adminOrigin) {
  const now = new Date();
  const result = await db.adminSession.updateMany({
    where: { tokenHash: req.adminSession.tokenHash, ...validSessionWhere(now) },
    data: { revokedAt: now },
  });
  if (result.count === 0) return rejectAdminSession(res);

  res.clearCookie(sessionCookie, sessionCookieOptions(req, adminOrigin));
  return res.status(204).end();
}
