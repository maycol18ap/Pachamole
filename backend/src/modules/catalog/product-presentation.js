import { createHash } from "node:crypto";
import sharp from "sharp";

export const maxProductPhotoBytes = 2 * 1024 * 1024;
export const productIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const productPresentationSelect = {
  description: true,
  imageAlt: true,
  photo: { select: { version: true } },
};

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const jpegSignature = Buffer.from("ffd8ff", "hex");

export function productPresentation({ id, description, imageAlt, photo }) {
  return {
    description: description ?? null,
    imageAlt: imageAlt ?? null,
    imageUrl: photo ? `/api/products/${id}/photo/${photo.version}` : null,
  };
}

function imageFormat(input) {
  if (input.subarray(0, 8).equals(pngSignature)) return "png";
  if (input.subarray(0, 3).equals(jpegSignature)) return "jpeg";
  if (input.subarray(0, 4).toString("ascii") === "RIFF" &&
      input.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
}

export async function prepareProductPhoto(input, expectedFormat) {
  return prepareCatalogImage(input, { expectedFormat, maxDimension: 1280 });
}

export async function prepareCatalogImage(input, { expectedFormat, maxDimension }) {
  if (input.length > maxProductPhotoBytes) return null;
  const kind = imageFormat(input);
  if (!kind || (expectedFormat && kind !== expectedFormat)) return null;
  try {
    const image = sharp(input, { limitInputPixels: 16_000_000, failOn: "warning" });
    const { pages = 1, format } = await image.metadata();
    if (pages !== 1 || format !== kind) return null;
    const bytes = await image.rotate().resize(maxDimension, maxDimension, {
      fit: "inside",
      withoutEnlargement: true,
    }).webp({ quality: 84 }).toBuffer();
    if (bytes.length > maxProductPhotoBytes) return null;
    const version = createHash("sha256").update(bytes).digest("hex");
    return { bytes, version };
  } catch {
    return null;
  }
}
