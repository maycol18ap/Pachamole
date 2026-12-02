import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";

export function createProductsRouter(db) {
  const router = Router();

  router.get("/products", async (req, res) => {
    const details = [];
    const { limit, offset } = readPagination(req.query, details);

    if (details.length > 0) {
      throw new ValidationError(details);
    }

    const rows = await db.product.findMany({
      where: { active: true },
      orderBy: [{ category: { slug: "asc" } }, { name: "asc" }, { id: "asc" }],
      skip: offset,
      take: limit + 1,
      select: {
        id: true,
        name: true,
        category: { select: { slug: true, name: true } },
        priceMinor: true,
        available: true,
      },
    });

    const products = rows.slice(0, limit).map(({ id, ...product }) => ({
      productId: id,
      ...product,
    }));

    res.json({
      products,
      nextOffset: rows.length > limit ? offset + limit : null,
    });
  });

  return router;
}
