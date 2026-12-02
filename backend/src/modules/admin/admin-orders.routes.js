import { OrderStatus, PaymentStatus } from "@prisma/client";
import { Router } from "express";
import { ValidationError } from "../../middleware/api-errors.js";
import { readPagination } from "../../middleware/pagination.js";
import { receiptStorageDirectory } from "../orders/receipts.js";

const terminalStates = [OrderStatus.cancelled, OrderStatus.delivered];
const orderStates = Object.values(OrderStatus);
const paymentStates = Object.values(PaymentStatus);
const uuidPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const receiptTypes = ["image/jpeg", "image/png"];

function receiptNotFound(res) {
  return res.status(404).json({ error: { code: "NOT_FOUND", message: "Comprobante no encontrado." } });
}
const selectOrder = {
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
  items: {
    orderBy: { productId: "asc" },
    select: {
      productId: true, productNameSnapshot: true, quantity: true, unitPriceMinor: true, lineTotalMinor: true,
    },
  },
  payment: {
    select: {
      paymentStatus: true,
      receipts: {
        orderBy: [{ uploadedAt: "asc" }, { id: "asc" }],
        select: { id: true, contentType: true, sizeBytes: true },
      },
    },
  },
};

export function createAdminOrdersRouter(db) {
  const router = Router();

  router.get("/", async (req, res) => {
    const { view = "active", orderStatus, paymentStatus } = req.query;
    const details = [];
    if (!["active", "history"].includes(view)) {
      details.push({ field: "view", message: "Debe ser active o history." });
    }
    if (orderStatus !== undefined && !orderStates.includes(orderStatus)) {
      details.push({ field: "orderStatus", message: "El estado del pedido no es válido." });
    }
    if (paymentStatus !== undefined && !paymentStates.includes(paymentStatus)) {
      details.push({ field: "paymentStatus", message: "El estado del pago no es válido." });
    }
    const { limit, offset } = readPagination(req.query, details);
    if (details.length) throw new ValidationError(details);

    const where = {};
    if (view === "active" || orderStatus !== undefined) {
      where.orderStatus = {
        ...(view === "active" && { notIn: terminalStates }),
        ...(orderStatus !== undefined && { equals: orderStatus }),
      };
    }
    if (paymentStatus !== undefined) where.payment = { is: { paymentStatus } };

    const rows = await db.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: offset,
      take: limit + 1,
      select: selectOrder,
    });
    const orders = rows.slice(0, limit).map(({ customerName, customerPhone, university, payment, items, ...order }) => ({
      ...order,
      customer: { name: customerName, phone: customerPhone },
      universityId: university.slug,
      paymentStatus: payment?.paymentStatus ?? null,
      items: items.map(({ productNameSnapshot, ...item }) => ({ ...item, name: productNameSnapshot })),
      receipts: payment?.receipts.map(({ id, ...receipt }) => ({ ...receipt, receiptId: id })) ?? [],
    }));
    return res.json({ orders, nextOffset: rows.length > limit ? offset + limit : null });
  });

  // Restrict captures to ASCII UUID characters before Express decodes them.
  router.get(/^\/([a-f\d-]{36})\/receipts\/([a-f\d-]{36})\/?$/i, async (req, res, next) => {
    const { 0: orderId, 1: receiptId } = req.params;
    if (!uuidPattern.test(orderId) || !uuidPattern.test(receiptId)) return receiptNotFound(res);

    const receipt = await db.receipt.findUnique({
      where: { id: receiptId, paymentOrderId: orderId },
      select: { storageKey: true, contentType: true },
    });
    if (!receipt || receipt.storageKey.length !== 36 || !uuidPattern.test(receipt.storageKey) ||
        !receiptTypes.includes(receipt.contentType)) return receiptNotFound(res);

    return res.sendFile(receipt.storageKey, {
      root: receiptStorageDirectory(),
      cacheControl: false,
      lastModified: false,
      acceptRanges: false,
      headers: {
        "Content-Type": receipt.contentType,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    }, (error) => {
      if (!error) return;
      if (!res.headersSent && error.status === 404) return receiptNotFound(res);
      return next(error);
    });
  });

  return router;
}
