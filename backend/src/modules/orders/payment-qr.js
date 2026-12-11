import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const backendDirectory = fileURLToPath(new URL("../../../", import.meta.url));

export async function loadPaymentQr(file) {
  if (!file) return null;

  try {
    const path = resolve(backendDirectory, file);
    const info = await stat(path);
    if (!info.isFile() || info.size > 2 * 1024 * 1024) return null;

    const qr = sharp(path, { limitInputPixels: 16_000_000, failOn: "warning" });
    const { format, pages = 1 } = await qr.metadata();
    if (pages !== 1 || !["jpeg", "png"].includes(format)) return null;

    return await qr.rotate().png().toBuffer();
  } catch {
    return null;
  }
}
