import { createHash, randomBytes } from "node:crypto";
import { ValidationError } from "../../middleware/api-errors.js";
import { MAX_DATABASE_INT } from "./order-request.js";

const localHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/La_Paz",
  hour: "2-digit",
  hourCycle: "h23",
});

export class OrderConflictError extends Error {}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function replay(record, fingerprint) {
  if (record.requestFingerprint !== fingerprint) {
    throw new OrderConflictError("La clave de idempotencia ya se usó con otro pedido.");
  }
  return record.initialResponse;
}

async function createOrder(db, order, keyHash, fingerprint, now) {
  const previous = await db.orderIdempotency.findUnique({ where: { keyHash } });
  if (previous) return replay(previous, fingerprint);

  const requestedFor = new Date(order.requestedFor);
  const hour = Number(localHour.format(requestedFor));
  if (requestedFor <= now() || hour < 11 || hour >= 22) {
    throw new ValidationError([{
      field: "requestedFor", message: "Usa una fecha futura dentro del horario de 11:00 a 22:00 (Bolivia).",
    }]);
  }
  const university = await db.university.findUnique({ where: { slug: order.universityId }, select: { id: true } });
  if (!university) {
    throw new ValidationError([{ field: "universityId", message: "La universidad no está habilitada." }]);
  }

  const products = await db.product.findMany({
    where: { id: { in: order.items.map(({ productId }) => productId) }, active: true, available: true },
    select: { id: true, name: true, priceMinor: true },
  });
  if (products.length !== order.items.length) {
    throw new OrderConflictError("Uno o más productos ya no están disponibles.");
  }
  const catalog = new Map(products.map((product) => [product.id, product]));
  let foodTotalMinor = 0;
  const items = order.items.map(({ productId, quantity }) => {
    const product = catalog.get(productId);
    const lineTotalMinor = product.priceMinor * quantity;
    foodTotalMinor += lineTotalMinor;
    if (foodTotalMinor > MAX_DATABASE_INT) {
      throw new ValidationError([{ field: "items", message: "El total de comida supera el límite." }]);
    }
    return { productId, quantity, productNameSnapshot: product.name, unitPriceMinor: product.priceMinor, lineTotalMinor };
  });

  const trackingToken = randomBytes(32).toString("base64url");
  const response = {
    publicId: `PM-${randomBytes(9).toString("hex").toUpperCase()}`,
    trackingToken, orderStatus: "pending", paymentStatus: "pending", foodTotalMinor,
  };
  await db.order.create({ data: {
    publicId: response.publicId,
    trackingTokenHash: sha256(trackingToken),
    universityId: university.id,
    customerName: order.customer.name,
    customerPhone: order.customer.phone,
    deliveryReference: order.deliveryReference,
    notes: order.notes,
    requestedFor,
    foodTotalMinor,
    items: { createMany: { data: items } },
    payment: { create: { method: "qr" } },
    auditEvents: { create: { actorType: "customer", eventType: "order_created", entityType: "order", toStatus: "pending", details: { paymentStatus: "pending" } } },
    idempotency: { create: { keyHash, requestFingerprint: fingerprint, initialResponse: response } },
  } });
  return response;
}

export async function registerOrder(db, { key, normalized }, now) {
  const keyHash = sha256(key);
  const fingerprint = sha256(JSON.stringify(normalized));
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(
        (transaction) => createOrder(transaction, normalized, keyHash, fingerprint, now),
        { isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (error.code !== "P2002" && error.code !== "P2034") throw error;
      const previous = await db.orderIdempotency.findUnique({ where: { keyHash } });
      if (previous) return replay(previous, fingerprint);
      if (attempt === 2) throw error;
    }
  }
}
