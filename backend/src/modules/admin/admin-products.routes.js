import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { isNonEmptyText, validateJsonObject } from "../../middleware/validation.js";
import { maxProductPhotoBytes, prepareProductPhoto, productIdPattern, productPresentation,
  productPresentationSelect } from "../catalog/product-presentation.js";
import { storeAdminMedia } from "../media/supabase-media-storage.js";
import { recordAdminActivity } from "./admin-session.js";

const maxPriceMinor = 2_147_483_647;
const isText = (value) => isNonEmptyText(value, 100) && !value.includes("\0");
const isBoolean = (value) => typeof value === "boolean";
const isNullableText = (limit) => (value) => value === null ||
  (typeof value === "string" && value.length <= limit && !value.includes("\0"));
const editableFields = {
  name: [isText, "Escribe un nombre de hasta 100 caracteres."],
  categorySlug: [isText, "Indica el slug de una categoría existente, de hasta 100 caracteres."],
  priceMinor: [(value) => Number.isInteger(value) && value >= 0 && value <= maxPriceMinor,
    "Indica un entero entre 0 y 2147483647 en centavos de boliviano."],
  active: [isBoolean, "Debe ser un booleano."],
  available: [isBoolean, "Debe ser un booleano."],
  description: [isNullableText(500), "Usa hasta 500 caracteres para la descripción."],
  imageAlt: [isNullableText(200), "Usa hasta 200 caracteres para el texto alternativo."],
};
const optionalFields = new Set(["description", "imageAlt"]);
const productInclude = { category: { select: { slug: true } }, photo: { select: { version: true } } };
const parsePhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxProductPhotoBytes + 1, fieldSize: 4096, files: 1, fields: 1, parts: 3 },
}).single("photo");

function readProduct(req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  return parsePhoto(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE" || req.file?.size > maxProductPhotoBytes) {
      return res.status(413).json({
        error: { code: "PAYLOAD_TOO_LARGE", message: "La foto supera los 2 MiB." },
      });
    }
    if (!error && req.file && typeof req.body?.product === "string") {
      try {
        req.body = JSON.parse(req.body.product);
        return next();
      } catch {
        return next(new ValidationError([{ field: "product", message: "Envía los datos del producto como JSON válido." }]));
      }
    }
    return next(new ValidationError([{ field: "photo", message: "Envía el JSON en product y un solo archivo en photo." }]));
  });
}

function validateProduct(editing) {
  return (req, res, next) => validateJsonObject((body) => {
    const details = [];
    if (editing && (typeof body.productId !== "string" ||
      !productIdPattern.test(body.productId) || body.productId.length !== 36)) {
      details.push({ field: "productId", message: "Indica un UUID válido." });
    }
    if (editing && !req.file && !Object.keys(editableFields).some((field) => Object.hasOwn(body, field))) {
      details.push({ field: "body", message: "Incluye al menos un campo editable." });
    }
    for (const [field, [valid, message]] of Object.entries(editableFields)) {
      const required = !editing && !optionalFields.has(field);
      if ((required || Object.hasOwn(body, field)) && !valid(body[field])) details.push({ field, message });
    }
    if (Object.keys(body).some((field) => !Object.hasOwn(editableFields, field) && !(editing && field === "productId"))) {
      details.push({ field: "body", message: "Solo se admiten los campos del contrato." });
    }
    return details;
  })(req, res, next);
}

function unknownCategory() {
  return new ValidationError([{ field: "categorySlug", message: "La categoría indicada no existe." }]);
}

function serializeProduct(product) {
  return {
    productId: product.id,
    name: product.name,
    categorySlug: product.category.slug,
    priceMinor: product.priceMinor,
    active: product.active,
    available: product.available,
    ...productPresentation(product),
  };
}

function missingProduct(res) {
  return res.status(404).json({ error: { code: "NOT_FOUND", message: "Producto no encontrado." } });
}

export function createAdminProductsRouter(db, mediaStorage) {
  const router = Router();

  router.get("/", async (req, res) => {
    const details = [];
    const { limit, offset } = readPagination(req.query, details);
    if (details.length) throw new ValidationError(details);

    const [rows, categories] = await Promise.all([
      db.product.findMany({
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: offset,
        take: limit + 1,
        select: {
          id: true, name: true, priceMinor: true, active: true, available: true,
          category: productInclude.category,
          ...productPresentationSelect,
        },
      }),
      db.category.findMany({ orderBy: { name: "asc" }, select: { slug: true, name: true } }),
    ]);
    res.json({
      products: rows.slice(0, limit).map(serializeProduct),
      categories,
      nextOffset: rows.length > limit ? offset + limit : null,
    });
  });

  function writeProduct(editing) {
    return async (req, res) => {
      const { productId, categorySlug, name, description, imageAlt, ...fields } = req.body;
      const data = { ...fields };
      if (name !== undefined) data.name = name.trim();
      if (description !== undefined) data.description = description?.trim() || null;
      if (imageAlt !== undefined) data.imageAlt = imageAlt?.trim() || null;
      const photo = req.file && await prepareProductPhoto(req.file.buffer);
      if (req.file && !photo) {
        return res.status(415).json({
          error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Usa una foto JPG, PNG o WebP válida de hasta 16 megapíxeles." },
        });
      }
      let product;
      try {
        if (categorySlug !== undefined) {
          const category = await db.category.findUnique({ where: { slug: categorySlug }, select: { id: true } });
          if (!category) throw unknownCategory();
          data.categoryId = category.id;
        }
        if (photo) {
          if (editing && !await db.product.findUnique({ where: { id: productId }, select: { id: true } })) {
            return missingProduct(res);
          }
          const id = editing ? productId : randomUUID();
          const storagePath = await storeAdminMedia(mediaStorage, "product", id, photo);
          const image = { ...photo, storagePath };
          if (!editing) data.id = id;
          data.photo = editing ? { upsert: { create: image, update: image } } : { create: image };
        }
        product = await db.$transaction(async (tx) => {
          const saved = editing
            ? await tx.product.update({ where: { id: productId }, data, include: productInclude })
            : await tx.product.create({ data, include: productInclude });
          await recordAdminActivity(tx, req.adminSession);
          return saved;
        });
      } catch (error) {
        if (error.code === "P2003" && categorySlug !== undefined) throw unknownCategory();
        if (editing && error.code === "P2025") return missingProduct(res);
        throw error;
      }
      return res.status(editing ? 200 : 201).json(serializeProduct(product));
    };
  }

  router.post("/", readProduct, validateProduct(false), writeProduct(false));
  router.patch("/", readProduct, validateProduct(true), writeProduct(true));
  return router;
}
