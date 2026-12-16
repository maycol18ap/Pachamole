import sharp from "sharp";

export async function loadPaymentQr(storage) {
  try {
    const bytes = await storage?.readQr();
    if (!bytes) return null;
    const qr = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
    const { format, pages = 1 } = await qr.metadata();
    if (pages !== 1 || !["jpeg", "png"].includes(format)) return null;

    return await qr.rotate().png().toBuffer();
  } catch {
    return null;
  }
}
