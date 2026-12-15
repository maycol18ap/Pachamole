import { Router } from "express";
import { rateLimit } from "../../middleware/rate-limit.js";
import { sha256 } from "./orders.service.js";
import { loadPaymentQr } from "./payment-qr.js";
import { readReceipt, saveReceipt } from "./receipts.js";
import { validateReview } from "./reviews.routes.js";

const trackingPrefix = "/orders/track/";
const notFound = { error: { code: "NOT_FOUND", message: "Pedido no encontrado." } };

function findTrackedOrder(db, token, select) {
  if (token.length !== 43 || Buffer.from(token, "base64url").toString("base64url") !== token) {
    return null;
  }
  return db.order.findUnique({ where: { trackingTokenHash: sha256(token) }, select });
}

function noStore(_req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

function canPayByQr(order) {
  return order?.orderStatus === "pending" && order.payment?.paymentStatus === "pending" && order.foodTotalMinor > 0;
}

export function createTrackingRouter(db, parseJson, { paymentQrFile = process.env.PAYMENT_QR_FILE } = {}) {
  const router = Router();
  const paymentQr = loadPaymentQr(paymentQrFile);
  const trackingFields = {
    publicId: true,
    orderStatus: true,
    foodTotalMinor: true,
    payment: { select: { paymentStatus: true } },
  };

  // No capture groups: Express should not decode malformed escape sequences as route parameters.
  router.get(/^\/orders\/track\/[^/]*\/?$/, noStore, rateLimit(120), async (req, res) => {
    const token = req.path.slice(trackingPrefix.length).replace(/\/$/, "");
    const order = await findTrackedOrder(db, token, {
      ...trackingFields, review: { select: { orderId: true } },
    });
    if (!order?.payment) return res.status(404).json(notFound);

    const paymentQrAvailable = canPayByQr(order) && Boolean(await paymentQr);
    return res.json({
      publicId: order.publicId,
      orderStatus: order.orderStatus,
      paymentStatus: order.payment.paymentStatus,
      foodTotalMinor: order.foodTotalMinor,
      ...(paymentQrAvailable && { paymentQrAvailable }),
      ...(order.orderStatus === "delivered" && order.review && { reviewSubmitted: true }),
    });
  });

  router.post(/^\/orders\/track\/[^/]*\/review\/?$/, noStore, rateLimit(10), async (req, res, next) => {
    const token = req.path.slice(trackingPrefix.length).replace(/\/review\/?$/, "");
    const order = await findTrackedOrder(db, token, { id: true, orderStatus: true });
    if (!order) return res.status(404).json(notFound);
    if (order.orderStatus !== "delivered") {
      return res.status(409).json({
        error: { code: "CONFLICT", message: "Puedes dejar una reseña cuando recibas el pedido." },
      });
    }
    res.locals.reviewOrderId = order.id;
    return next();
  }, parseJson, validateReview, async (req, res) => {
    // Entregado es un estado final. La clave primaria conserva el primer envío incluso ante reintentos concurrentes.
    const { rating, comment, authorName } = req.body;
    const { count } = await db.orderReview.createMany({
      data: { orderId: res.locals.reviewOrderId, rating, comment: comment.trim(), authorName: authorName?.trim() || null },
      skipDuplicates: true,
    });
    return res.status(count ? 201 : 200).json({ reviewSubmitted: true });
  });

  router.get(/^\/orders\/track\/[^/]*\/payment-qr\/?$/, noStore, rateLimit(120), async (req, res) => {
    const token = req.path.slice(trackingPrefix.length).replace(/\/payment-qr\/?$/, "");
    const order = await findTrackedOrder(db, token, trackingFields);
    if (!order?.payment) return res.status(404).json(notFound);

    const image = canPayByQr(order) && await paymentQr;
    if (!image) {
      return res.status(404).json({ error: { code: "NOT_FOUND", message: "QR de pago no disponible." } });
    }
    return res.set("X-Content-Type-Options", "nosniff").type("image/png").send(image);
  });

  router.post(/^\/orders\/track\/[^/]*\/receipt\/?$/, noStore, rateLimit(10), async (req, res, next) => {
    const token = req.path.slice(trackingPrefix.length).replace(/\/receipt\/?$/, "");
    const order = await findTrackedOrder(db, token, {
      id: true,
      publicId: true,
      orderStatus: true,
      payment: { select: { paymentStatus: true } },
    });
    if (!order?.payment) return res.status(404).json(notFound);
    req.receiptOrder = order;
    next();
  }, readReceipt, (req, res) => saveReceipt(db, req, res));

  return router;
}
