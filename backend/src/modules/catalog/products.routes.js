import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { productIdPattern, productPresentation, productPresentationSelect } from "./product-presentation.js";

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
      orderBy: [{ category: { slug: "asc" } }, { priceMinor: "asc" }, { name: "asc" }, { id: "asc" }],
      skip: offset,
      take: limit + 1,
      select: {
        id: true,
        name: true,
        category: { select: { slug: true, name: true } },
        priceMinor: true,
        available: true,
        ...productPresentationSelect,
      },
    });

    const products = rows.slice(0, limit).map((product) => ({
      productId: product.id,
      name: product.name,
      category: product.category,
      priceMinor: product.priceMinor,
      available: product.available,
      ...productPresentation(product),
    }));

    res.set("Cache-Control", "no-cache").json({
      products,
      nextOffset: rows.length > limit ? offset + limit : null,
    });
  });

  router.get("/products/:productId/photo/:version", async (req, res) => {
    const { productId, version } = req.params;
    const valid = productId.length === 36 && productIdPattern.test(productId) &&
      version.length === 64 && /^[0-9a-f]+$/.test(version);
    const photo = valid && await db.productPhoto.findFirst({
      where: { productId, version },
      select: { bytes: true },
    });
    if (!photo) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Foto no encontrada." } });

    res.set("Cache-Control", "public, max-age=3600");
    res.set("X-Content-Type-Options", "nosniff");
    return res.type("image/webp").send(Buffer.from(photo.bytes));
  });

  return router;
}
