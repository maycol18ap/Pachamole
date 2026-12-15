import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { rateLimit } from "../../middleware/rate-limit.js";
import { isNonEmptyText, validateJsonObject } from "../../middleware/validation.js";
import { recordAdminActivity } from "../admin/admin-session.js";

const statuses = new Set(["pending", "published", "hidden"]);
const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const newestFirst = [{ createdAt: "desc" }, { orderId: "desc" }];
const publicFields = { rating: true, comment: true, authorName: true };
const adminFields = { ...publicFields, orderId: true, createdAt: true, status: true };

export const validateReview = validateJsonObject((body) => {
  const details = [];
  if (Object.keys(body).some((key) => key !== "rating" && key !== "comment" && key !== "authorName")) {
    details.push({ field: "body", message: "Envía solo la calificación, el comentario y el nombre público opcional." });
  }
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) {
    details.push({ field: "rating", message: "Elige entre 1 y 5 estrellas." });
  }
  if (!isNonEmptyText(body.comment, 500) || !body.comment.isWellFormed() || /[\0\p{Bidi_Control}]/u.test(body.comment)) {
    details.push({ field: "comment", message: "Escribe un comentario válido de hasta 500 caracteres." });
  }
  if (body.authorName !== undefined && (typeof body.authorName !== "string"
    || body.authorName.length > 40 || !body.authorName.isWellFormed()
    || /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(body.authorName))) {
    details.push({ field: "authorName", message: "Escribe un nombre o alias de hasta 40 caracteres en una sola línea." });
  }
  return details;
});

const validateModeration = validateJsonObject((body) => (
  Object.keys(body).length === 1 && (body.status === "published" || body.status === "hidden")
    ? []
    : [{ field: "status", message: "Elige publicar u ocultar la reseña." }]
));

export function createPublicReviewsRouter(db) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.get("/", rateLimit(120), async (_req, res) => {
    const reviews = await db.orderReview.findMany({
      where: { status: "published" }, orderBy: newestFirst, take: 6, select: publicFields,
    });
    return res.json({
      reviews: reviews.map(({ rating, comment, authorName }) => ({ rating, comment, ...(authorName && { authorName }) })),
    });
  });
  return router;
}

export function createAdminReviewsRouter(db) {
  const router = Router();
  router.get("/", async (req, res) => {
    const details = [];
    const { limit, offset } = readPagination(req.query, details);
    const { status } = req.query;
    if (status !== undefined && !statuses.has(status)) {
      details.push({ field: "status", message: "Elige un estado válido de reseña." });
    }
    if (details.length) throw new ValidationError(details);

    const reviews = await db.orderReview.findMany({
      where: { status }, orderBy: newestFirst, skip: offset, take: limit + 1, select: adminFields,
    });
    return res.json({ reviews: reviews.slice(0, limit), nextOffset: reviews.length > limit ? offset + limit : null });
  });

  router.patch("/:orderId", validateModeration, async (req, res) => {
    const { orderId } = req.params;
    if (!uuidPattern.test(orderId)) {
      throw new ValidationError([{ field: "orderId", message: "Indica un UUID válido." }]);
    }
    const status = req.body.status;
    const updated = await db.$transaction(async (tx) => {
      const { count } = await tx.orderReview.updateMany({ where: { orderId }, data: { status } });
      if (count) await recordAdminActivity(tx, req.adminSession);
      return count;
    });
    return updated
      ? res.json({ status })
      : res.status(404).json({ error: { code: "NOT_FOUND", message: "Reseña no encontrada." } });
  });
  return router;
}
