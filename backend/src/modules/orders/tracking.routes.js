import { Router } from "express";
import { rateLimit } from "../../middleware/rate-limit.js";
import { sha256 } from "./orders.service.js";

const trackingPrefix = "/orders/track/";
const notFound = { error: { code: "NOT_FOUND", message: "Pedido no encontrado." } };

export function createTrackingRouter(db) {
  const router = Router();

  // No capture groups: Express should not decode malformed escape sequences as route parameters.
  router.get(/^\/orders\/track\/[^/]*\/?$/, (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  }, rateLimit(120), async (req, res) => {
    const token = req.path.slice(trackingPrefix.length).replace(/\/$/, "");
    if (token.length !== 43 || Buffer.from(token, "base64url").toString("base64url") !== token) {
      return res.status(404).json(notFound);
    }

    const order = await db.order.findUnique({
      where: { trackingTokenHash: sha256(token) },
      select: {
        publicId: true,
        orderStatus: true,
        foodTotalMinor: true,
        payment: { select: { paymentStatus: true } },
      },
    });
    if (!order?.payment) return res.status(404).json(notFound);

    return res.json({
      publicId: order.publicId,
      orderStatus: order.orderStatus,
      paymentStatus: order.payment.paymentStatus,
      foodTotalMinor: order.foodTotalMinor,
    });
  });

  return router;
}
