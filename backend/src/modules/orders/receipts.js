import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import sharp from "sharp";
import { ValidationError } from "../../middleware/api-errors.js";

const maxSize = 5 * 1024 * 1024;
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const jpegSignature = Buffer.from("ffd8ff", "hex");
const defaultDirectory = fileURLToPath(new URL("../../../.private/receipts/", import.meta.url));
const storageDirectory = () => process.env.RECEIPT_STORAGE_DIR || defaultDirectory;
const parseReceipt = multer({
  storage: multer.memoryStorage(),
  // Multer signals the limit when it is reached, so allow one extra byte.
  limits: { fileSize: maxSize + 1, files: 1, fields: 0, parts: 2 },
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

export async function loadReceiptFile(storageKey) {
  // The upload stores a generated UUID as the filename.
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(storageKey) || storageKey.length !== 36) {
    return null;
  }
  try {
    return await readFile(join(storageDirectory(), storageKey));
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code)) return null;
    throw error;
  }
}

export function readReceipt(req, res, next) {
  const order = req.receiptOrder;
  if (!acceptsReceipt(order?.orderStatus, order?.payment?.paymentStatus)) return conflict(res);
  if (!req.is("multipart/form-data")) {
    return fail(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Envía el archivo como multipart/form-data.");
  }

  return parseReceipt(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE" || req.file?.size > maxSize) {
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

export async function saveReceipt(db, req, res) {
  const { buffer, size } = req.file;
  const contentType = await imageContentType(buffer);
  if (!contentType) {
    return fail(res, 415, "UNSUPPORTED_MEDIA_TYPE", "El comprobante debe ser una imagen JPG o PNG válida.");
  }

  const directory = storageDirectory();
  const storageKey = randomUUID();
  const path = join(directory, storageKey);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = await open(path, "wx", 0o600);
  let order;
  try {
    try {
      await file.writeFile(buffer);
    } finally {
      await file.close();
    }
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
      return current;
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    await unlink(path);
    // Prisma wraps SQLSTATEs from the locking query as raw query errors.
    if (error.code === "P2034" ||
        (error.code === "P2010" && ["40001", "40P01"].includes(error.meta?.code))) {
      return fail(res, 409, "CONFLICT", "El pedido cambió durante la subida. Vuelve a intentarlo.");
    }
    throw error;
  }
  if (!order) {
    await unlink(path);
    return conflict(res);
  }
  return res.status(201).json({
    publicId: order.publicId,
    orderStatus: order.orderStatus,
    paymentStatus: "under_review",
  });
}
