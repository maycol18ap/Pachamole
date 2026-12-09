import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { isNonEmptyText, validateJsonObject } from "../../middleware/validation.js";
import { recordAdminActivity } from "../admin/admin-session.js";
import { readVerifiedMedia, storeAdminMedia } from "../media/supabase-media-storage.js";
import { maxProductPhotoBytes, prepareCatalogImage, productIdPattern } from "./product-presentation.js";

const maxInteger = 2_147_483_647;
const isUuid = (value) => typeof value === "string" && value.length === 36 && productIdPattern.test(value);
const isPrice = (value) => value === null || (Number.isInteger(value) && value >= 0 && value <= maxInteger);
const fields = {
  productId: [isUuid, "Elige un producto del catálogo."],
  imageAlt: [(value) => isNonEmptyText(value, 200) && !value.includes("\0"), "Describe la imagen en hasta 200 caracteres."],
  position: [(value) => Number.isInteger(value) && value >= 1 && value <= maxInteger, "La posición debe ser un entero positivo."],
  active: [(value) => typeof value === "boolean", "Indica si el banner está habilitado."],
  expectedPriceMinor: [isPrice, "Indica un precio válido en centavos o deja este campo vacío."],
};
const productSelect = { name: true, priceMinor: true, active: true, available: true };
const bannerSelect = {
  id: true, productId: true, imageAlt: true, position: true, active: true,
  expectedPriceMinor: true, imageVersion: true, product: { select: productSelect },
};
const publicWhere = { active: true, product: { active: true, available: true } };
const orderBy = [{ position: "asc" }, { id: "asc" }];
const parseImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxProductPhotoBytes + 1, fieldSize: 4096, files: 1, fields: 1, parts: 3 },
}).single("image");

function validateField(field, message) {
  return new ValidationError([{ field, message }]);
}

function readBanner(req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  return parseImage(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE" || req.file?.size > maxProductPhotoBytes) {
      return res.status(413).json({
        error: { code: "PAYLOAD_TOO_LARGE", message: "La imagen supera los 2 MiB." },
      });
    }
    if (error || !req.file || typeof req.body?.banner !== "string") {
      return next(validateField("image", "Envía el JSON en banner y un solo archivo en image."));
    }
    try {
      req.body = JSON.parse(req.body.banner);
    } catch {
      return next(validateField("banner", "Envía los datos del anuncio como JSON válido."));
    }
    return next();
  });
}

function validateBanner(editing) {
  return (req, res, next) => {
    if (editing && !isUuid(req.params.bannerId)) return next(validateField("bannerId", "Indica un UUID válido."));
    return validateJsonObject((body) => {
      const details = [];
      if (!editing && !req.file) details.push({ field: "image", message: "Selecciona una imagen." });
      for (const [field, [valid, message]] of Object.entries(fields)) {
        const required = !editing && field !== "expectedPriceMinor";
        if ((required || Object.hasOwn(body, field)) && !valid(body[field])) details.push({ field, message });
      }
      const keys = Object.keys(body);
      if (keys.some((field) => !Object.hasOwn(fields, field)) || (editing && !keys.length && !req.file)) {
        details.push({ field: "body", message: "Incluye al menos un campo del anuncio o una imagen de reemplazo." });
      }
      return details;
    })(req, res, next);
  };
}

function matchesPrice({ expectedPriceMinor, product }) {
  return expectedPriceMinor === null || expectedPriceMinor === product.priceMinor;
}

function serializeBanner(banner, publicOnly) {
  const { id, productId, imageAlt, position, active, expectedPriceMinor, imageVersion, product } = banner;
  const imageUrl = `/api${publicOnly ? "" : "/admin"}/home-banners/${id}/image/${imageVersion}`;
  const presentation = { bannerId: id, productId, imageAlt, imageUrl, expectedPriceMinor };
  return publicOnly ? presentation : { ...presentation, position, active, product };
}

function listBanners(db, publicOnly) {
  return async (req, res) => {
    const details = [];
    const { limit, offset } = readPagination(req.query, details);
    if (details.length) throw new ValidationError(details);
    const rows = await db.homeBanner.findMany({
      where: publicOnly ? publicWhere : undefined, orderBy, skip: offset, take: limit + 1, select: bannerSelect,
    });
    const page = rows.slice(0, limit);
    if (publicOnly) res.set("Cache-Control", "no-cache");
    return res.json({
      banners: (publicOnly ? page.filter(matchesPrice) : page).map((row) => serializeBanner(row, publicOnly)),
      nextOffset: rows.length > limit ? offset + limit : null,
    });
  };
}

function missingBanner(res) {
  return res.status(404).json({ error: { code: "NOT_FOUND", message: "Anuncio no encontrado." } });
}

function getImage(db, publicOnly, mediaStorage) {
  return async (req, res) => {
    if (publicOnly) res.set("Cache-Control", "no-cache");
    const { bannerId, version } = req.params;
    if (!isUuid(bannerId) || version.length !== 64 || !/^[a-f0-9]+$/.test(version)) return missingBanner(res);
    const where = { id: bannerId, imageVersion: version, ...(publicOnly && publicWhere) };
    const publication = { expectedPriceMinor: true, product: { select: { priceMinor: true } } };
    const banner = await db.homeBanner.findUnique({
      where,
      select: { ...publication, ...(mediaStorage ? { storagePath: true } : { imageBytes: true }) },
    });
    if (!banner || (publicOnly && !matchesPrice(banner))) return missingBanner(res);

    let bytes = banner.imageBytes ?? await readVerifiedMedia(mediaStorage, "banner", bannerId, version, banner.storagePath);
    if (!bytes) {
      const fallback = await db.homeBanner.findUnique({ where, select: { ...publication, imageBytes: true } });
      if (!fallback || (publicOnly && !matchesPrice(fallback))) return missingBanner(res);
      bytes = fallback.imageBytes;
    }
    res.set("X-Content-Type-Options", "nosniff");
    return res.type("image/webp").send(Buffer.from(bytes));
  };
}

function writeBanner(db, editing, mediaStorage) {
  return async (req, res) => {
    const data = { ...req.body };
    if (data.imageAlt !== undefined) data.imageAlt = data.imageAlt.trim();
    const image = req.file && await prepareCatalogImage(req.file.buffer, { maxDimension: 1920 });
    if (req.file && !image) {
      return res.status(415).json({
        error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Usa una imagen JPG, PNG o WebP válida de hasta 16 megapíxeles." },
      });
    }
    const unknownProduct = () => validateField("productId", "El producto indicado no existe.");
    try {
      if (data.productId && !await db.product.findUnique({ where: { id: data.productId }, select: { id: true } })) {
        throw unknownProduct();
      }
      if (image) {
        const id = editing ? req.params.bannerId : randomUUID();
        if (editing && !await db.homeBanner.findUnique({ where: { id }, select: { id: true } })) {
          return missingBanner(res);
        }
        data.storagePath = await storeAdminMedia(mediaStorage, "banner", id, image);
        data.imageVersion = image.version;
        data.imageBytes = image.bytes;
        if (!editing) data.id = id;
      }
      const saved = await db.$transaction(async (tx) => {
        const banner = editing
          ? await tx.homeBanner.update({ where: { id: req.params.bannerId }, data, select: bannerSelect })
          : await tx.homeBanner.create({ data, select: bannerSelect });
        await recordAdminActivity(tx, req.adminSession);
        return banner;
      });
      return res.status(editing ? 200 : 201).json(serializeBanner(saved, false));
    } catch (error) {
      if (error.code === "P2003") throw unknownProduct();
      if (editing && error.code === "P2025") return missingBanner(res);
      throw error;
    }
  };
}

export function createHomeBannersRouter(db, mediaStorage) {
  const router = Router();
  router.get("/", listBanners(db, true));
  router.get("/:bannerId/image/:version", getImage(db, true, mediaStorage));
  return router;
}

export function createAdminHomeBannersRouter(db, mediaStorage) {
  const router = Router();
  router.get("/", listBanners(db, false));
  router.get("/:bannerId/image/:version", getImage(db, false, mediaStorage));
  router.post("/", readBanner, validateBanner(false), writeBanner(db, false, mediaStorage));
  router.patch("/:bannerId", readBanner, validateBanner(true), writeBanner(db, true, mediaStorage));
  return router;
}
