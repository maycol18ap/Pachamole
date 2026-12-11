import { createHash } from "node:crypto";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sha256 = /^[a-f0-9]{64}$/;

const locations = {
  product: { bucket: "media-publica", directory: "productos", visibility: "public" },
  banner: { bucket: "media-privada", directory: "banners", visibility: "authenticated" },
};

export function mediaLocation(kind, id, version) {
  if (!Object.hasOwn(locations, kind) || !uuid.test(id) || id.length !== 36
    || !sha256.test(version) || version.length !== 64) {
    throw new Error("El medio necesita un identificador y una versión válidos.");
  }
  const { bucket, directory, visibility } = locations[kind];
  return { bucket, path: `${directory}/${id.toLowerCase()}/${version}.webp`, visibility, version };
}

export function matchesMediaVersion(bytes, version) {
  return createHash("sha256").update(bytes).digest("hex") === version;
}
