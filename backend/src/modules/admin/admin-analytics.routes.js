import { PaymentStatus } from "@prisma/client";
import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { summarizeSales } from "./admin-analytics-summary.js";

const verifiedOrder = { payment: { is: { paymentStatus: PaymentStatus.verified } } };

async function findUniversitySales(db, skip, take) {
  return db.$transaction(async (tx) => {
    const groups = await tx.order.groupBy({
      by: ["universityId"],
      where: verifiedOrder,
      orderBy: { universityId: "asc" },
      _count: { _all: true },
      _sum: { foodTotalMinor: true },
      skip,
      take,
    });
    if (groups.length === 0) return [];

    const universities = await tx.university.findMany({
      where: { id: { in: groups.map(({ universityId }) => universityId) } },
      select: { id: true, slug: true },
    });
    const slugById = new Map(universities.map(({ id, slug }) => [id, slug]));
    return groups.map(({ universityId, _count, _sum }) => ({
      universityId: slugById.get(universityId),
      orderCount: _count._all,
      foodTotalMinor: _sum.foodTotalMinor,
    }));
  }, { isolationLevel: "RepeatableRead" });
}

async function findProductSales(db, skip, take) {
  const groups = await db.orderItem.groupBy({
    by: ["productId"],
    where: { order: { is: verifiedOrder } },
    orderBy: { productId: "asc" },
    _sum: { quantity: true, lineTotalMinor: true },
    skip,
    take,
  });
  return groups.map(({ productId, _sum }) => ({
    productId,
    quantity: _sum.quantity,
    foodTotalMinor: _sum.lineTotalMinor,
  }));
}

export function createAdminAnalyticsRouter(db) {
  const router = Router();

  router.get("/summary", async (req, res) => {
    const { period = "7d" } = req.query;
    return res.json(await summarizeSales(db, period));
  });

  router.get("/", async (req, res) => {
    const { groupBy = "university" } = req.query;
    const details = [];
    if (groupBy !== "university" && groupBy !== "product") {
      details.push({ field: "groupBy", message: "Elige university o product." });
    }
    const { limit, offset } = readPagination(req.query, details);
    if (details.length) throw new ValidationError(details);

    const findSales = groupBy === "university" ? findUniversitySales : findProductSales;
    const rows = await findSales(db, offset, limit + 1);
    return res.json({
      rows: rows.slice(0, limit),
      nextOffset: rows.length > limit ? offset + limit : null,
    });
  });

  return router;
}
