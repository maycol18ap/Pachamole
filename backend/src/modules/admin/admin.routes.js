import cors from "cors";
import { Router } from "express";
import { handleApiNotFound, ValidationError } from "../../middleware/api-errors.js";
import { isObject } from "../../middleware/validation.js";
import { createAdminHomeBannersRouter } from "../catalog/home-banners.routes.js";
import { createHomeExamNoticeRouter } from "../catalog/home-exam-notice.routes.js";
import { createAdminReviewsRouter } from "../orders/reviews.routes.js";
import { createAdminAnalyticsRouter } from "./admin-analytics.routes.js";
import { isAdminPassword, normalizeAdminUsername, verifyAdminPassword } from "./admin-credentials.js";
import { requireAdminOrigin, validateAdminOrigin } from "./admin-origin.js";
import { createAdminOrdersRouter } from "./admin-orders.routes.js";
import { limitAdminRequests } from "./admin-rate-limit.js";
import { createAdminProductsRouter } from "./admin-products.routes.js";
import { issueAdminSession, requireAdminSession, revokeAdminSession } from "./admin-session.js";

function validateLogin(req, _res, next) {
  if (!isObject(req.body)) {
    throw new ValidationError([{ field: "body", message: "Debe ser un objeto JSON." }]);
  }
  const { username, password } = req.body;
  const normalizedUsername = normalizeAdminUsername(username);
  const details = [];
  if (!normalizedUsername) {
    details.push({ field: "username", message: "Usa de 3 a 64 letras ASCII, números, puntos, guiones o guiones bajos, comenzando con letra o número." });
  }
  if (!isAdminPassword(password)) {
    details.push({ field: "password", message: "Debe ser un texto UTF-8 de 1 a 1024 bytes." });
  }
  if (details.length) throw new ValidationError(details);

  req.adminUsername = normalizedUsername;
  return next();
}

export function createAdminRouter(db, parseJson, { origin, protectedRoutes, mediaStorage, paymentStorage, orderEvents } = {}) {
  const allowedOrigin = validateAdminOrigin(origin);
  const router = Router();
  const requireSession = requireAdminSession(db);

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.use(cors({ origin: allowedOrigin || false, credentials: true }));
  router.use(requireAdminOrigin(allowedOrigin));

  router.post("/login",
    limitAdminRequests(db, "login-ip", 30, (req) => req.socket.remoteAddress?.replace(/^::ffff:/, "")),
    parseJson,
    validateLogin,
    limitAdminRequests(db, "login-account", 5, (req) => req.adminUsername),
    async (req, res) => {
      const admin = await db.admin.findUnique({
        where: { username: req.adminUsername },
        select: { id: true, active: true, passwordHash: true },
      });
      const matches = await verifyAdminPassword(admin?.passwordHash, req.body.password);
      if (!admin?.active || !admin.passwordHash || !matches) {
        return res.status(401).json({
          error: { code: "ADMIN_LOGIN_FAILED", message: "Credenciales inválidas." },
        });
      }

      await issueAdminSession(db, req, res, admin.id, allowedOrigin);
      return res.json({ authenticated: true });
    },
  );

  if (orderEvents) router.get("/orders/events", requireSession, orderEvents.connect);
  router.use("/orders", requireSession, createAdminOrdersRouter(db, parseJson, paymentStorage));
  router.use("/analytics", requireSession, createAdminAnalyticsRouter(db));

  router.post("/logout",
    requireSession,
    limitAdminRequests(db, "logout-session", 20, (req) => req.adminSession.tokenHash),
    (req, res) => revokeAdminSession(db, req, res, allowedOrigin),
  );

  router.use("/products", requireSession, parseJson, createAdminProductsRouter(db, mediaStorage));
  router.use("/home-banners", requireSession, parseJson, createAdminHomeBannersRouter(db, mediaStorage));
  router.use("/home-exam-notice", requireSession, parseJson, createHomeExamNoticeRouter(db, true));
  router.use("/reviews", requireSession, parseJson, createAdminReviewsRouter(db));
  if (protectedRoutes) router.use(requireSession, parseJson, protectedRoutes);
  router.use(handleApiNotFound);
  return router;
}
