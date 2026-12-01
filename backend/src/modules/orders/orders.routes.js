import { Router } from "express";
import { rateLimit } from "../../middleware/rate-limit.js";
import { readOrderRequest, validateCreateOrder } from "./order-request.js";
import { OrderConflictError, registerOrder } from "./orders.service.js";

export function createOrdersRouter(db, now = Date.now) {
  const router = Router();

  router.post("/orders", rateLimit(30), validateCreateOrder, async (req, res) => {
    const order = readOrderRequest(req);
    try {
      const response = await registerOrder(db, order, now);
      return res.set("Cache-Control", "no-store").status(201).json(response);
    } catch (error) {
      if (!(error instanceof OrderConflictError)) throw error;
      return res.status(409).json({ error: { code: "CONFLICT", message: error.message } });
    }
  });

  return router;
}
