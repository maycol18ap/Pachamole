import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { validateJsonObject } from "../../middleware/validation.js";
import { exportCostVersion } from "./costs-xlsx.js";
import { costProductFields, CostConflictError, findOrderCosts, presentCostProduct, saveProductCosts, versionInfo } from "./costs.service.js";

const uuid = (value) => typeof value === "string" && value.length === 36 &&
  /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
const versionFields = { ...versionInfo, inputs: true, results: true };

function missing(res, message) {
  return res.status(404).json({ error: { code: "NOT_FOUND", message } });
}

function pagination(query) {
  const details = [];
  const options = readPagination(query, details);
  if (details.length) throw new ValidationError(details);
  return options;
}

const validateWrite = validateJsonObject((body) => {
  if (!Object.keys(body).every((field) => field === "expectedVersionId" || field === "inputs")) {
    return [{ field: "body", message: "Solo se admiten expectedVersionId e inputs." }];
  }
  if (body.expectedVersionId !== null && !uuid(body.expectedVersionId)) {
    return [{ field: "expectedVersionId", message: "Indica el UUID de la versión abierta o null para una ficha nueva." }];
  }
  return [];
});

export function createProductCostsRouter(db) {
  const router = Router();
  router.get("/costs", async (req, res) => {
    const { limit, offset } = pagination(req.query);
    const rows = await db.product.findMany({
      orderBy: [{ name: "asc" }, { id: "asc" }], skip: offset, take: limit + 1,
      select: { ...costProductFields, costSheet: { select: { currentVersionId: true } } },
    });
    return res.json({ products: rows.slice(0, limit).map(presentCostProduct), nextOffset: rows.length > limit ? offset + limit : null });
  });

  router.get("/:productId/costs", async (req, res) => {
    const id = req.params.productId;
    if (!uuid(id)) return missing(res, "Producto no encontrado.");
    const row = await db.product.findUnique({
      where: { id }, select: { ...costProductFields, costSheet: { select: {
        currentVersionId: true, currentVersion: { select: versionFields },
      } } },
    });
    if (!row) return missing(res, "Producto no encontrado.");
    return res.json({ product: presentCostProduct(row), version: row.costSheet?.currentVersion ?? null });
  });

  router.put("/:productId/costs", validateWrite, async (req, res) => {
    const id = req.params.productId;
    if (!uuid(id)) return missing(res, "Producto no encontrado.");
    const { expectedVersionId, inputs } = req.body;
    try {
      const saved = await saveProductCosts(db, id, expectedVersionId?.toLowerCase() ?? null, inputs, req.adminSession);
      return saved ? res.status(expectedVersionId ? 200 : 201).json(saved) : missing(res, "Producto no encontrado.");
    } catch (error) {
      if (!(error instanceof CostConflictError) && !["P2002", "P2034"].includes(error.code)) throw error;
      return res.status(409).json({ error: { code: "CONFLICT", message: new CostConflictError().message } });
    }
  });

  router.get("/:productId/costs/history", async (req, res) => {
    const productId = req.params.productId;
    if (!uuid(productId) || !await db.product.findUnique({ where: { id: productId }, select: { id: true } })) {
      return missing(res, "Producto no encontrado.");
    }
    const { limit, offset } = pagination(req.query);
    const rows = await db.productCostVersion.findMany({
      where: { productId }, select: versionInfo, skip: offset, take: limit + 1,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return res.json({ versions: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null });
  });

  router.get("/:productId/costs/history/:versionId", async (req, res) => {
    const { productId, versionId } = req.params;
    if (!uuid(productId) || !uuid(versionId)) return missing(res, "Versión no encontrada.");
    const version = await db.productCostVersion.findUnique({
      where: { productId_id: { productId, id: versionId } }, select: versionFields,
    });
    return version ? res.json({ version }) : missing(res, "Versión no encontrada.");
  });

  router.get("/:productId/costs/export", async (req, res) => {
    const { productId } = req.params;
    const { versionId } = req.query;
    if (!uuid(productId) || (versionId !== undefined && !uuid(versionId))) {
      return missing(res, "Ficha de costos no encontrada.");
    }
    const version = versionId
      ? await db.productCostVersion.findUnique({
        where: { productId_id: { productId, id: versionId } }, select: versionFields,
      })
      : (await db.productCostSheet.findUnique({
        where: { productId }, select: { currentVersion: { select: versionFields } },
      }))?.currentVersion;
    if (!version) return missing(res, "Ficha de costos no encontrada.");
    const xlsx = await exportCostVersion(version);
    return res.attachment(`costos-${version.id}.xlsx`).set("X-Content-Type-Options", "nosniff").send(Buffer.from(xlsx));
  });
  return router;
}

export function createOrderCostsRouter(db) {
  const router = Router();
  router.get("/:orderId/costs", async (req, res) => {
    const { orderId } = req.params;
    const costs = uuid(orderId) && await findOrderCosts(db, orderId);
    return costs ? res.json(costs) : missing(res, "Pedido no encontrado.");
  });
  return router;
}
