import { Router } from "express";
import { rateLimit } from "../../middleware/rate-limit.js";
import { readOrderRequest, validateCreateOrder } from "./order-request.js";
import { createOrderSchedule, ORDER_TIME_ZONE } from "./order-schedule.js";
import { OrderConflictError, registerOrder } from "./orders.service.js";

export function createOrdersRouter(db, now = Date.now, schedule = createOrderSchedule(), onOrderCreated) {
  const router = Router();

  router.get("/slots", async (req, res) => {
    const { date } = req.query;
    const availability = await schedule.getAvailability(db, date, now());
    return res.set("Cache-Control", "no-store").json({ date, timeZone: ORDER_TIME_ZONE, ...availability });
  });

  router.post("/orders", rateLimit(30), validateCreateOrder, async (req, res) => {
    const order = readOrderRequest(req);
    try {
      const { response, created } = await registerOrder(db, order, now, schedule);
      res.set("Cache-Control", "no-store").status(201).json(response);
      if (created) onOrderCreated?.();
    } catch (error) {
      if (!(error instanceof OrderConflictError)) throw error;
      return res.status(409).json({ error: { code: "CONFLICT", message: error.message } });
    }
  });

  return router;
}
