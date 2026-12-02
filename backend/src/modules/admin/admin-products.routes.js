import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { isNonEmptyText, validateJsonObject } from "../../middleware/validation.js";
import { recordAdminActivity } from "./admin-session.js";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const maxPriceMinor = 2_147_483_647;
const isText = (value) => isNonEmptyText(value, 100) && !value.includes("\0");
const isBoolean = (value) => typeof value === "boolean";
const editableFields = {
  name: [isText, "Escribe un nombre de hasta 100 caracteres."],
  categorySlug: [isText, "Indica el slug de una categoría existente, de hasta 100 caracteres."],
  priceMinor: [(value) => Number.isInteger(value) && value >= 0 && value <= maxPriceMinor,
    "Indica un entero entre 0 y 2147483647 en centavos de boliviano."],
  active: [isBoolean, "Debe ser un booleano."],
  available: [isBoolean, "Debe ser un booleano."],
};

function validateProduct(editing) {
  return validateJsonObject((body) => {
    const details = [];
    if (editing && (typeof body.productId !== "string" || !uuid.test(body.productId) || body.productId.length !== 36)) {
      details.push({ field: "productId", message: "Indica un UUID válido." });
    }
    if (editing && !Object.keys(editableFields).some((field) => Object.hasOwn(body, field))) {
      details.push({ field: "body", message: "Incluye al menos un campo editable." });
    }
    for (const [field, [valid, message]] of Object.entries(editableFields)) {
      if ((!editing || Object.hasOwn(body, field)) && !valid(body[field])) details.push({ field, message });
    }
    if (Object.keys(body).some((field) => !Object.hasOwn(editableFields, field) && !(editing && field === "productId"))) {
      details.push({ field: "body", message: "Solo se admiten los campos del contrato." });
    }
    return details;
  });
}

function unknownCategory() {
  return new ValidationError([{ field: "categorySlug", message: "La categoría indicada no existe." }]);
}

export function createAdminProductsRouter(db) {
  const router = Router();

  function writeProduct(editing) {
    return async (req, res) => {
      const { productId, categorySlug, name, ...fields } = req.body;
      const data = { ...fields };
      if (name !== undefined) data.name = name.trim();
      const include = { category: { select: { slug: true } } };
      let product;
      try {
        product = await db.$transaction(async (tx) => {
          if (categorySlug !== undefined) {
            const category = await tx.category.findUnique({ where: { slug: categorySlug }, select: { id: true } });
            if (!category) throw unknownCategory();
            data.categoryId = category.id;
          }
          const saved = editing
            ? await tx.product.update({ where: { id: productId }, data, include })
            : await tx.product.create({ data, include });
          await recordAdminActivity(tx, req.adminSession);
          return saved;
        });
      } catch (error) {
        if (error.code === "P2003" && categorySlug !== undefined) throw unknownCategory();
        if (editing && error.code === "P2025") {
          return res.status(404).json({ error: { code: "NOT_FOUND", message: "Producto no encontrado." } });
        }
        throw error;
      }
      return res.status(editing ? 200 : 201).json({
        productId: product.id,
        name: product.name,
        categorySlug: product.category.slug,
        priceMinor: product.priceMinor,
        active: product.active,
        available: product.available,
      });
    };
  }

  router.post("/", validateProduct(false), writeProduct(false));
  router.patch("/", validateProduct(true), writeProduct(true));
  return router;
}
