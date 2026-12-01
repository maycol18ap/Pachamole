import { ValidationError } from "../../middleware/api-errors.js";
import { validateJsonObject } from "../../middleware/validation.js";
import { validateOrderFields } from "./order.validation.js";

export const MAX_DATABASE_INT = 2_147_483_647;
const uuidPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const uuidV4Pattern = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

export const validateCreateOrder = validateJsonObject((body) => {
  const details = validateOrderFields(body);
  if (details.length > 0) return details;

  const fields = [
    ["customer.name", body.customer.name],
    ["deliveryReference", body.deliveryReference],
    ["notes", body.notes],
  ];
  for (const [field, value] of fields) {
    if (value?.includes("\0")) details.push({ field, message: "Contiene un carácter inválido." });
  }
  body.items.forEach(({ productId }, index) => {
    if (productId.length !== 36 || !uuidPattern.test(productId)) {
      details.push({ field: `items[${index}].productId`, message: "Debe ser un UUID del catálogo." });
    }
  });
  return details;
});

export function readOrderRequest(req) {
  const key = req.get("Idempotency-Key");
  if (key?.length !== 36 || !uuidV4Pattern.test(key)) {
    throw new ValidationError([{ field: "Idempotency-Key", message: "Envía un UUID v4 aleatorio por intento." }]);
  }

  const { customer, universityId, deliveryReference, notes, requestedFor, items } = req.body;
  const quantities = new Map();
  for (const item of items) {
    const id = item.productId.toLowerCase();
    const quantity = (quantities.get(id) ?? 0) + item.quantity;
    if (quantity > MAX_DATABASE_INT) {
      throw new ValidationError([{ field: "items", message: "La cantidad por producto supera el límite." }]);
    }
    quantities.set(id, quantity);
  }
  const normalized = {
    customer: { name: customer.name.trim(), phone: customer.phone },
    universityId,
    deliveryReference: deliveryReference.trim(),
    notes: notes?.trim() || null,
    requestedFor: new Date(requestedFor).toISOString(),
    items: [...quantities.keys()].sort().map((productId) => ({ productId, quantity: quantities.get(productId) })),
  };

  return { key: key.toLowerCase(), normalized };
}
