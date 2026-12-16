import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import healthRouter from "./modules/health/health.routes.js";
import { createHomeBannersRouter } from "./modules/catalog/home-banners.routes.js";
import { createHomeExamNoticeRouter } from "./modules/catalog/home-exam-notice.routes.js";
import { createProductsRouter } from "./modules/catalog/products.routes.js";
import { createUniversitiesRouter } from "./modules/catalog/universities.routes.js";
import { createOrdersRouter } from "./modules/orders/orders.routes.js";
import { createTrackingRouter } from "./modules/orders/tracking.routes.js";
import { createPublicReviewsRouter } from "./modules/orders/reviews.routes.js";
import { createAdminRouter } from "./modules/admin/admin.routes.js";
import { createAdminOrderEvents } from "./modules/admin/admin-order-events.js";
import { handleApiError, handleApiNotFound } from "./middleware/api-errors.js";
import { prisma } from "./config/prisma.js";
import { getConfiguredMediaStorage } from "./modules/media/supabase-media-storage.js";
import { getPaymentStorage } from "./modules/orders/payment-storage.js";

export const JSON_BODY_LIMIT = 100 * 1024;
const frontendDist = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));

export function createApp(apiRouter, database = prisma, adminOptions,
  mediaStorage = getConfiguredMediaStorage(process.env), paymentStorage = getPaymentStorage(process.env)) {
  const app = express();
  const orderEvents = createAdminOrderEvents(database);
  const parseJson = express.json({ limit: JSON_BODY_LIMIT, strict: false });
  app.use("/api/admin", createAdminRouter(database, parseJson, {
    origin: process.env.ADMIN_ORIGIN,
    ...adminOptions,
    mediaStorage,
    paymentStorage,
    orderEvents,
  }));
  app.use(cors({ origin: "http://localhost:5173" }));
  app.use("/api", createTrackingRouter(database, parseJson, { paymentStorage }));
  app.use("/api/reviews", createPublicReviewsRouter(database));
  app.use(parseJson);
  app.use("/api", healthRouter);
  app.use("/api", createProductsRouter(database, mediaStorage));
  app.use("/api/home-banners", createHomeBannersRouter(database, mediaStorage));
  app.use("/api/home-exam-notice", createHomeExamNoticeRouter(database));
  app.use("/api", createUniversitiesRouter(database));
  app.use("/api", createOrdersRouter(database, undefined, undefined, orderEvents.publish));
  if (apiRouter) {
    app.use("/api", apiRouter);
  }
  app.use("/api", handleApiNotFound);
  app.use(express.static(frontendDist));
  app.use(handleApiError);
  return app;
}

export default createApp();
