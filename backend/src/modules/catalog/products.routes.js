import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readVerifiedMedia } from "../media/supabase-media-storage.js";
import { readPagination } from "../../middleware/pagination.js";
import { productIdPattern, productPresentation, productPresentationSelect } from "./product-presentation.js";

export function createProductsRouter(db, mediaStorage) {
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
    const where = { productId, version };
    const photo = valid && await db.productPhoto.findFirst({
      where,
      select: mediaStorage ? { storagePath: true } : { bytes: true },
    });
    const bytes = photo && (photo.bytes
      ?? await readVerifiedMedia(mediaStorage, "product", productId, version, photo.storagePath)
      ?? (await db.productPhoto.findFirst({ where, select: { bytes: true } }))?.bytes);
    if (!bytes) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Foto no encontrada." } });

    res.set("Cache-Control", "public, max-age=3600");
    res.set("X-Content-Type-Options", "nosniff");
    return res.type("image/webp").send(Buffer.from(bytes));
  });

  return router;
}
