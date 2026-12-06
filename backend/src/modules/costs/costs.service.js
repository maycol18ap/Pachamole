import { Prisma } from "@prisma/client";
import { calculateProductionCosts, formulaVersion, validateCostInputs } from "../../../../shared/production-costs.mjs";
import { ValidationError } from "../../middleware/api-errors.js";
import { recordAdminActivity } from "../admin/admin-session.js";

const EstimateDecimal = Prisma.Decimal.clone({ precision: 40 });

export const costProductFields = { id: true, name: true, priceMinor: true };

export function presentCostProduct({ id, name, priceMinor, costSheet }) {
  return { id, name, priceMinor, currentCostVersionId: costSheet?.currentVersionId ?? null };
}

export const versionInfo = {
  id: true, createdAt: true, adminId: true, adminUsername: true, formulaVersion: true, sourceSheet: true,
};

export class CostConflictError extends Error {
  constructor() {
    super("La ficha cambió desde que la abriste. Vuelve a cargarla antes de guardar.");
  }
}

export function prepareCostVersion(inputs) {
  const details = validateCostInputs(inputs);
  if (details.length) throw new ValidationError(details);
  const normalized = {
    ...inputs,
    name: inputs.name.trim(),
    code: inputs.code.trim(),
    ingredients: inputs.ingredients.map((item) => ({ ...item, name: item.name.trim(), unit: item.unit.trim() })),
  };
  return { formulaVersion, inputs: normalized, results: calculateProductionCosts(normalized) };
}

export async function appendCostVersion(tx, productId, expectedId, admin, prepared, sourceSheet) {
  const version = await tx.productCostVersion.create({
    data: {
      ...prepared, productId, adminId: admin.id, adminUsername: admin.username, sourceSheet,
    },
    select: { ...versionInfo, inputs: true, results: true },
  });
  if (expectedId === null) {
    await tx.productCostSheet.create({ data: { productId, currentVersionId: version.id } });
    return version;
  }

  const updated = await tx.productCostSheet.updateMany({
    where: { productId, currentVersionId: expectedId },
    data: { currentVersionId: version.id },
  });
  if (updated.count !== 1) throw new CostConflictError();
  return version;
}

export function saveProductCosts(db, productId, expectedId, inputs, session) {
  const prepared = prepareCostVersion(inputs);
  return db.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: productId },
      select: { ...costProductFields, costSheet: { select: {
        currentVersionId: true, currentVersion: { select: { sourceSheet: true } },
      } } },
    });
    if (!product) return null;
    if ((product.costSheet?.currentVersionId ?? null) !== expectedId) throw new CostConflictError();
    const admin = await tx.admin.findUniqueOrThrow({
      where: { id: session.adminId },
      select: { id: true, username: true },
    });
    const version = await appendCostVersion(tx, productId, expectedId, admin, prepared, product.costSheet?.currentVersion.sourceSheet);
    await recordAdminActivity(tx, session);
    return {
      product: presentCostProduct({ ...product, costSheet: { currentVersionId: version.id } }),
      version,
    };
  });
}

function lineAmount(perPortion, quantity) {
  return new EstimateDecimal(perPortion).times(quantity).toDecimalPlaces(2, EstimateDecimal.ROUND_HALF_UP);
}

export async function findOrderCosts(db, id) {
  const order = await db.order.findUnique({
    where: { id },
    select: { publicId: true, items: {
      orderBy: { productId: "asc" },
      select: {
        productId: true, productNameSnapshot: true, quantity: true,
        costVersion: { select: { id: true, createdAt: true, results: true } },
      },
    } },
  });
  if (!order) return null;

  let known = 0;
  let variable = new EstimateDecimal(0);
  let total = new EstimateDecimal(0);
  const items = order.items.map(({ productId, productNameSnapshot: name, quantity, costVersion }) => {
    const item = { productId, name, quantity, estimate: null };
    if (!costVersion) return item;
    const { variablePerPortion, totalPerPortion } = costVersion.results;
    const variableLine = lineAmount(variablePerPortion, quantity);
    const totalLine = lineAmount(totalPerPortion, quantity);
    variable = variable.plus(variableLine);
    total = total.plus(totalLine);
    known += 1;
    return { ...item, estimate: {
      versionId: costVersion.id, versionDate: costVersion.createdAt,
      variablePerPortion, totalPerPortion, variableLine: variableLine.toFixed(2), totalLine: totalLine.toFixed(2),
    } };
  });

  return {
    publicId: order.publicId, items,
    coverage: known === 0 ? "none" : known === items.length ? "complete" : "partial",
    subtotal: known === 0 ? null : { variable: variable.toFixed(2), total: total.toFixed(2) },
  };
}
