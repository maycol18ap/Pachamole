import { randomUUID } from "node:crypto";
import multer from "multer";
import sharp from "sharp";
import { ValidationError } from "../../middleware/api-errors.js";
import { maxReceiptBytes, paymentStorageUnavailable } from "./payment-storage.js";

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const jpegSignature = Buffer.from("ffd8ff", "hex");
const parseReceipt = multer({
  storage: multer.memoryStorage(),
  // Multer signals the limit when it is reached, so allow one extra byte.
  limits: { fileSize: maxReceiptBytes + 1, files: 1, fields: 0, parts: 2 },
}).single("receipt");

function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function conflict(res) {
  return fail(res, 409, "CONFLICT", "El pedido no admite comprobantes en su estado actual.");
}

function acceptsReceipt(orderStatus, paymentStatus) {
  return orderStatus === "pending" && ["pending", "under_review"].includes(paymentStatus);
}

export async function loadReceiptFile(storage, { storageKey, contentType }) {
  // The database stores the UUID only. The adapter supplies the private path.
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(storageKey) || storageKey.length !== 36) {
    return null;
  }
  if (!storage) throw paymentStorageUnavailable();
  return storage.readReceipt(storageKey, contentType);
}

export function readReceipt(req, res, next) {
  const order = req.receiptOrder;
  if (!acceptsReceipt(order?.orderStatus, order?.payment?.paymentStatus)) return conflict(res);
  if (!req.is("multipart/form-data")) {
    return fail(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Envía el archivo como multipart/form-data.");
  }

  return parseReceipt(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE" || req.file?.size > maxReceiptBytes) {
      return fail(res, 413, "PAYLOAD_TOO_LARGE", "El comprobante supera los 5 MiB.");
    }
    if (error || !req.file) {
      return next(new ValidationError([{ field: "receipt", message: "Envía un solo archivo en receipt." }]));
    }
    return next();
  });
}

async function imageContentType(bytes) {
  let expectedFormat;
  if (bytes.subarray(0, pngSignature.length).equals(pngSignature)) expectedFormat = "png";
  else if (bytes.subarray(0, jpegSignature.length).equals(jpegSignature)) expectedFormat = "jpeg";
  else return null;

  try {
    const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
    const { format } = await image.metadata();
    if (format !== expectedFormat) return null;
    await image.raw().toBuffer();
    return `image/${format}`;
  } catch {
    return null;
  }
}

async function reconcileFailedReceipt(db, storage, storageKey, canRemove) {
  try {
    const reference = await db.receipt.findUnique({ where: { storageKey }, select: { paymentOrderId: true } });
    if (reference) return reference;
    if (canRemove) {
      await storage.removeReceipt(storageKey);
      return null;
    }
  } catch {
    // Preserve the object if PostgreSQL cannot confirm the reference or Storage cannot confirm deletion.
  }
  console.warn("Comprobante pendiente de reconciliación en almacenamiento privado.");
  return null;
}

export async function saveReceipt(db, storage, req, res) {
  const { buffer, size } = req.file;
  const contentType = await imageContentType(buffer);
  if (!contentType) {
    return fail(res, 415, "UNSUPPORTED_MEDIA_TYPE", "El comprobante debe ser una imagen JPG o PNG válida.");
  }

  if (!storage) throw paymentStorageUnavailable();
  const storageKey = randomUUID();
  await storage.writeReceipt(storageKey, buffer, contentType);

  let submittedForCommit;
  let order;
  try {
    order = await db.$transaction(async (tx) => {
      // Lock both rows until commit, including when under_review needs no payment update.
      const [current] = await tx.$queryRaw`
        SELECT o.id, o.public_id AS "publicId", o.order_status::text AS "orderStatus",
               p.payment_status::text AS "paymentStatus"
        FROM pachamole.orders AS o
        JOIN pachamole.payments AS p ON p.order_id = o.id
        WHERE o.id = ${req.receiptOrder.id}::uuid
        FOR NO KEY UPDATE OF o, p
      `;
      if (!current || !acceptsReceipt(current.orderStatus, current.paymentStatus)) return null;

      const fromStatus = current.paymentStatus;
      if (fromStatus === "pending") {
        await tx.payment.update({
          where: { orderId: current.id },
          data: { paymentStatus: "under_review" },
        });
      }
      const receipt = await tx.receipt.create({
        data: { paymentOrderId: current.id, storageKey, contentType, sizeBytes: size },
        select: { id: true },
      });
      await tx.auditEvent.create({
        data: {
          orderId: current.id,
          actorType: "customer",
          eventType: "receipt_uploaded",
          entityType: "payment",
          fromStatus,
          toStatus: "under_review",
          details: { receiptId: receipt.id },
        },
      });
      submittedForCommit = current;
      return current;
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    // Prisma wraps SQLSTATEs from the locking query as raw query errors.
    const rolledBack = error.code === "P2034" ||
      (error.code === "P2010" && ["40001", "40P01"].includes(error.meta?.code));
    // A lost commit response may race this lookup. A missing row alone cannot confirm rollback.
    const reference = await reconcileFailedReceipt(db, storage, storageKey, rolledBack || !submittedForCommit);
    if (rolledBack) {
      return fail(res, 409, "CONFLICT", "El pedido cambió durante la subida. Vuelve a intentarlo.");
    }
    if (!submittedForCommit || reference?.paymentOrderId !== submittedForCommit.id) throw error;
    order = submittedForCommit;
  }
  if (!order) {
    await reconcileFailedReceipt(db, storage, storageKey, true);
    return conflict(res);
  }
  return res.status(201).json({
    publicId: order.publicId,
    orderStatus: order.orderStatus,
    paymentStatus: "under_review",
  });
}
