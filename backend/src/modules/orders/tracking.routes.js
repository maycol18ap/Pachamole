import { Router } from "express";
import { rateLimit } from "../../middleware/rate-limit.js";
import { sha256 } from "./orders.service.js";
import { readReceipt, saveReceipt } from "./receipts.js";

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

export function createTrackingRouter(db) {
  const router = Router();

  // No capture groups: Express should not decode malformed escape sequences as route parameters.
  router.get(/^\/orders\/track\/[^/]*\/?$/, noStore, rateLimit(120), async (req, res) => {
    const token = req.path.slice(trackingPrefix.length).replace(/\/$/, "");
    const order = await findTrackedOrder(db, token, {
      publicId: true,
      orderStatus: true,
      foodTotalMinor: true,
      payment: { select: { paymentStatus: true } },
    });
    if (!order?.payment) return res.status(404).json(notFound);

    return res.json({
      publicId: order.publicId,
      orderStatus: order.orderStatus,
      paymentStatus: order.payment.paymentStatus,
      foodTotalMinor: order.foodTotalMinor,
    });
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
