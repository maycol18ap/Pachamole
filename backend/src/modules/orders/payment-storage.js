import { mkdir, open, readFile, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MediaStorageError } from "../../middleware/api-errors.js";
import { getSupabaseStorageCredentials } from "../media/supabase-storage-config.js";

const bucket = "pagos-privados";
const qrPath = "qr/qr-pachamole.png";
const receiptPath = (storageKey) => `comprobantes/${storageKey}`;
const backendDirectory = fileURLToPath(new URL("../../../", import.meta.url));
export const maxReceiptBytes = 5 * 1024 * 1024;
const maxQrBytes = 2 * 1024 * 1024;

export function paymentStorageUnavailable() {
  return new MediaStorageError("El almacenamiento privado de pagos no está disponible. Vuelve a intentarlo.");
}

async function boundedBytes(response, limit) {
  if (!response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw paymentStorageUnavailable();
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > limit) throw paymentStorageUnavailable();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

export function createSupabasePaymentStorage({ origin, key, readTimeoutMs = 3_000, writeTimeoutMs = 15_000 }) {
  const baseUrl = new URL("/storage/v1/", origin);

  async function request(path, timeoutMs, options) {
    return fetch(new URL(path, baseUrl), {
      ...options,
      headers: { apikey: key, ...options?.headers },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async function withPrivateBucket(timeoutMs, operation) {
    try {
      const response = await request(`bucket/${bucket}`, timeoutMs);
      if (!response.ok) {
        await response.body?.cancel();
        throw paymentStorageUnavailable();
      }
      const info = await response.json();
      if (info.id !== bucket || info.public !== false) throw paymentStorageUnavailable();
      return await operation();
    } catch {
      throw paymentStorageUnavailable();
    }
  }

  async function read(path, limit, contentType) {
    return withPrivateBucket(readTimeoutMs, async () => {
      const response = await request(`object/authenticated/${bucket}/${path}`, readTimeoutMs);
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        if (error?.code === "NoSuchKey" || error?.error === "NoSuchKey" ||
            ([400, 404].includes(response.status) && error?.error === "not_found" &&
             String(error.statusCode ?? response.status) === "404")) return null;
        throw paymentStorageUnavailable();
      }
      if (contentType && response.headers.get("content-type")?.split(";")[0] !== contentType) {
        await response.body?.cancel();
        throw paymentStorageUnavailable();
      }
      return boundedBytes(response, limit);
    });
  }

  return {
    readQr: () => read(qrPath, maxQrBytes),
    readReceipt: (storageKey, contentType) => read(receiptPath(storageKey), maxReceiptBytes, contentType),
    writeReceipt(storageKey, body, contentType) {
      return withPrivateBucket(writeTimeoutMs, async () => {
        const response = await request(`object/${bucket}/${receiptPath(storageKey)}`, writeTimeoutMs, {
          method: "POST",
          headers: { "Content-Type": contentType, "Cache-Control": "no-store", "x-upsert": "false" },
          body,
        });
        await response.body?.cancel();
        if (!response.ok) throw paymentStorageUnavailable();
      });
    },
    removeReceipt(storageKey) {
      return withPrivateBucket(writeTimeoutMs, async () => {
        const response = await request(`object/${bucket}`, writeTimeoutMs, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: [receiptPath(storageKey)] }),
        });
        const removed = response.ok && await response.json();
        if (!response.ok) await response.body?.cancel();
        if (!Array.isArray(removed) || !removed.some(({ name }) => name === receiptPath(storageKey))) {
          throw paymentStorageUnavailable();
        }
      });
    },
  };
}

async function readLocalFile(path, limit) {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > limit) return null;
    return await readFile(path);
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code)) return null;
    throw error;
  }
}

export function getPaymentStorage(env) {
  const credentials = getSupabaseStorageCredentials(env);
  if (credentials) return createSupabasePaymentStorage(credentials);
  if (env.NODE_ENV === "production" || env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_SERVICE_ID ||
      env.SUPABASE_MEDIA_URL || env.SUPABASE_MEDIA_SECRET_KEY) return null;

  const directory = env.RECEIPT_STORAGE_DIR || join(backendDirectory, ".private", "receipts");
  return {
    readQr: () => env.PAYMENT_QR_FILE && readLocalFile(resolve(backendDirectory, env.PAYMENT_QR_FILE), maxQrBytes),
    readReceipt: (storageKey) => readLocalFile(join(directory, storageKey), maxReceiptBytes),
    async writeReceipt(storageKey, bytes) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const path = join(directory, storageKey);
      const file = await open(path, "wx", 0o600);
      try {
        try {
          await file.writeFile(bytes);
        } finally {
          await file.close();
        }
      } catch (error) {
        await unlink(path);
        throw error;
      }
    },
    removeReceipt: (storageKey) => unlink(join(directory, storageKey)),
  };
}
