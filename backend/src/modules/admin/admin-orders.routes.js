import { DeliveryMethod, OrderStatus, PaymentStatus } from "@prisma/client";
import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { isNonEmptyText, validateJsonObject } from "../../middleware/validation.js";
import { MAX_DATABASE_INT } from "../orders/order-request.js";
import { OrderConflictError } from "../orders/orders.service.js";
import { loadReceiptFile } from "../orders/receipts.js";
import { getPaymentStorage } from "../orders/payment-storage.js";
import { changeDelivery, changeOrderStatus, changePayment } from "./admin-order-changes.js";

const terminalStatuses = [OrderStatus.cancelled, OrderStatus.delivered];
const attentionStatuses = [PaymentStatus.issue, PaymentStatus.refund_pending];
const needsAttention = { payment: { is: { paymentStatus: { in: attentionStatuses } } } };
const activeOrder = [{ requestedFor: "asc" }, { createdAt: "asc" }, { id: "asc" }];
const historyOrder = [{ createdAt: "desc" }, { id: "asc" }];
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const missingOrder = { error: { code: "NOT_FOUND", message: "Pedido o pago no encontrado." } };
const missingReceipt = { error: { code: "NOT_FOUND", message: "Comprobante no encontrado." } };
const receiptTypes = new Set(["image/jpeg", "image/png"]);

const orderFields = {
  id: true,
  publicId: true,
  customerName: true,
  customerPhone: true,
  university: { select: { slug: true } },
  deliveryReference: true,
  notes: true,
  requestedFor: true,
  orderStatus: true,
  foodTotalMinor: true,
  delivery: { select: { method: true, coordinationNotes: true } },
  items: {
    orderBy: { productId: "asc" },
    select: { productId: true, productNameSnapshot: true, quantity: true, unitPriceMinor: true, lineTotalMinor: true },
  },
  payment: {
    select: {
      paymentStatus: true,
      receipts: {
        orderBy: [{ uploadedAt: "desc" }, { id: "asc" }],
        select: { id: true, contentType: true, sizeBytes: true },
      },
    },
  },
};

function listOptions(query) {
  const { view = "active", orderStatus, paymentStatus } = query;
  const details = [];
  for (const [field, value, choices] of [
    ["view", view, ["active", "history"]],
    ["orderStatus", orderStatus, Object.values(OrderStatus)],
    ["paymentStatus", paymentStatus, Object.values(PaymentStatus)],
  ]) {
    if (value !== undefined && !choices.includes(value)) {
      details.push({ field, message: `Valores admitidos: ${choices.join(", ")}.` });
    }
  }
  const pagination = readPagination(query, details);
  if (details.length) throw new ValidationError(details);
  return { view, orderStatus, paymentStatus, ...pagination };
}

async function findPage(db, { view, orderStatus, paymentStatus, limit, offset }) {
  const history = view === "history";
  const where = {
    orderStatus: {
      [history ? "in" : "notIn"]: terminalStatuses,
      ...(orderStatus && { equals: orderStatus }),
    },
    ...(paymentStatus && { payment: { is: { paymentStatus } } }),
  };
  const take = limit + 1;
  const find = (filter, skip, size) => db.order.findMany({
    where: filter, skip, take: size, orderBy: history ? historyOrder : activeOrder, select: orderFields,
  });
  if (!history || paymentStatus) return find(where, offset, take);

  // Both groups use the same chronological order. Translate the page offset across the boundary.
  const priority = { ...where, ...needsAttention };
  const priorityCount = await db.order.count({ where: priority });
  const first = offset < priorityCount ? await find(priority, offset, take) : [];
  if (first.length === take) return first;
  const rest = await find({ ...where, NOT: needsAttention }, Math.max(0, offset - priorityCount), take - first.length);
  return [...first, ...rest];
}

function presentOrder({ customerName, customerPhone, university, items, payment, ...order }) {
  return {
    ...order,
    customer: { name: customerName, phone: customerPhone },
    universityId: university.slug,
    paymentStatus: payment?.paymentStatus ?? null,
    items: items.map(({ productNameSnapshot, ...item }) => ({ ...item, name: productNameSnapshot })),
    receipts: payment?.receipts.map(({ id, ...receipt }) => ({ ...receipt, receiptId: id })) ?? [],
  };
}

function validText(value, limit) {
  return isNonEmptyText(value, limit) && value.isWellFormed() && !/\p{Cc}/u.test(value);
}

const invalidReason = { field: "reason", message: "Indica un motivo de 1 a 500 caracteres sin caracteres de control." };

const validatePayment = validateJsonObject(({ paymentStatus, creditedAmountMinor, bankReference, reason }) => {
  if (!Object.values(PaymentStatus).includes(paymentStatus)) {
    return [{ field: "paymentStatus", message: "Indica un estado de pago válido." }];
  }
  const details = [];
  if (paymentStatus === PaymentStatus.verified || paymentStatus === PaymentStatus.refund_pending) {
    if (!Number.isInteger(creditedAmountMinor) || creditedAmountMinor < 0 || creditedAmountMinor > MAX_DATABASE_INT) {
      details.push({ field: "creditedAmountMinor", message: "Indica un importe entero en centavos dentro del rango permitido." });
    }
    if (bankReference != null && !validText(bankReference, 120)) {
      details.push({ field: "bankReference", message: "Indica un texto de 1 a 120 caracteres sin caracteres de control." });
    }
  }
  if (paymentStatus !== PaymentStatus.verified && paymentStatus !== PaymentStatus.pending && !validText(reason, 500)) {
    details.push(invalidReason);
  }
  return details;
});

const validateOrderStatus = validateJsonObject((body) => {
  const { orderStatus, reason } = body;
  if (!Object.values(OrderStatus).includes(orderStatus)) {
    return [{ field: "orderStatus", message: "Indica un estado de pedido válido." }];
  }
  const details = [];
  if (orderStatus === OrderStatus.cancelled && !validText(reason, 500)) details.push(invalidReason);
  for (const field of ["method", "deliveryMethod"]) {
    if (Object.hasOwn(body, field)) {
      details.push({ field, message: "El método de entrega se define en una operación separada." });
    }
  }
  return details;
});

const validateDelivery = validateJsonObject(({ method, coordinationNotes }) => {
  const details = [];
  if (!Object.values(DeliveryMethod).includes(method)) {
    details.push({ field: "method", message: "Elige walking o external." });
  }
  if (coordinationNotes != null && !validText(coordinationNotes, 500)) {
    details.push({ field: "coordinationNotes", message: "Indica una nota de 1 a 500 caracteres sin caracteres de control, o null." });
  }
  return details;
});

function respondToOrderChange(db, change) {
  return async (req, res) => {
    const [, id] = req.path.split("/");
    if (id.length !== 36 || !uuid.test(id)) return res.status(404).json(missingOrder);
    try {
      const result = await change(db, id, req.adminSession.adminId, req.body);
      return result ? res.json(result) : res.status(404).json(missingOrder);
    } catch (error) {
      if (!(error instanceof OrderConflictError)) throw error;
      return res.status(409).json({ error: { code: "CONFLICT", message: error.message } });
    }
  };
}

export function createAdminOrdersRouter(db, parseJson, paymentStorage = getPaymentStorage(process.env)) {
  const router = Router();

  router.get("/", async (req, res) => {
    const options = listOptions(req.query);
    const { limit, offset } = options;
    const { rows, attentionCount } = await db.$transaction(async (tx) => ({
      rows: await findPage(tx, options),
      attentionCount: await tx.order.count({ where: needsAttention }),
    }), { isolationLevel: "RepeatableRead" });
    return res.json({
      orders: rows.slice(0, limit).map(presentOrder),
      nextOffset: rows.length > limit ? offset + limit : null,
      attentionCount,
    });
  });

  // The path has no captures so malformed escapes also get the common 404.
  router.get(/^\/[^/]+\/receipts\/[^/]+\/?$/, async (req, res) => {
    const [, id, , receiptId] = req.path.split("/");
    if (id.length !== 36 || receiptId.length !== 36 || !uuid.test(id) || !uuid.test(receiptId)) {
      return res.status(404).json(missingReceipt);
    }
    const receipt = await db.receipt.findUnique({
      where: { id: receiptId, paymentOrderId: id },
      select: { storageKey: true, contentType: true },
    });
    const file = receiptTypes.has(receipt?.contentType) && await loadReceiptFile(paymentStorage, receipt);
    if (!file) return res.status(404).json(missingReceipt);

    return res.set("Content-Disposition", "inline")
      .set("X-Content-Type-Options", "nosniff")
      .type(receipt.contentType)
      .send(file);
  });

  router.patch(/^\/[^/]+\/payment\/?$/i, parseJson, validatePayment, respondToOrderChange(db, changePayment));
  router.patch(/^\/[^/]+\/status\/?$/i, parseJson, validateOrderStatus, respondToOrderChange(db, changeOrderStatus));
  router.patch(/^\/[^/]+\/delivery\/?$/i, parseJson, validateDelivery, respondToOrderChange(db, changeDelivery));

  return router;
}
