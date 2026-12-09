import { MediaStorageError } from "../../middleware/api-errors.js";
import { maxProductPhotoBytes } from "../catalog/product-presentation.js";
import { matchesMediaVersion, mediaLocation } from "./media-location.js";

const writeTimeoutMs = 15_000;

export function createMediaStorage({ origin, key, timeoutMs = 2_000 }) {
  const baseUrl = new URL("/storage/v1/", origin).href;
  const auth = { apikey: key };

  function request(path, options, limitMs = timeoutMs) {
    return fetch(baseUrl + path, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(limitMs),
    });
  }

  async function checkBucket({ bucket, visibility }) {
    const response = await request(`bucket/${bucket}`, { headers: auth }, writeTimeoutMs);
    const info = await response.json().catch(() => null);
    if (!response.ok || info?.id !== bucket || info.public !== (visibility === "public")) {
      throw new Error("La visibilidad del bucket no coincide con la configuración esperada.");
    }
  }

  return {
    checkBucket,
    async checkBuckets() {
      await checkBucket({ bucket: "media-publica", visibility: "public" });
      await checkBucket({ bucket: "media-privada", visibility: "authenticated" });
    },

    async put({ bucket, path }, bytes) {
      const response = await request(`object/${bucket}/${path}`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "image/webp", "x-upsert": "false" },
        body: bytes,
      }, writeTimeoutMs);
      if (response.status === 400) {
        const error = await response.json().catch(() => null);
        if (error?.error === "Duplicate" || error?.statusCode === "409") return false;
      } else {
        await response.body?.cancel();
        if (response.ok) return true;
        if (response.status === 409) return false;
      }
      throw new Error("Storage rechazó la copia.");
    },

    async read({ bucket, path, visibility, version }, limitMs = timeoutMs) {
      const response = await request(`object/${visibility}/${bucket}/${path}`, {
        headers: visibility === "authenticated" ? auth : undefined,
      }, limitMs);
      const contentType = response.headers.get("content-type")?.split(";")[0];
      if (!response.ok || contentType !== "image/webp"
        || Number(response.headers.get("content-length")) > maxProductPhotoBytes) {
        await response.body?.cancel();
        throw new Error("Storage no devolvió una imagen WebP válida.");
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > maxProductPhotoBytes || !matchesMediaVersion(bytes, version)) {
        throw new Error("La copia no coincide con la versión de la imagen.");
      }
      return bytes;
    },
  };
}

export function getConfiguredMediaStorage(env, { projectRef, timeoutMs } = {}) {
  const { SUPABASE_MEDIA_URL: origin, SUPABASE_MEDIA_SECRET_KEY: key } = env;
  const match = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(origin ?? "");
  if (!match || (projectRef && match[1] !== projectRef) || !/^sb_secret_[a-zA-Z0-9_-]+$/.test(key ?? "")) {
    return null;
  }
  return createMediaStorage({ origin, key, timeoutMs });
}

export async function putVerifiedMedia(storage, location, bytes) {
  const uploaded = await storage.put(location, bytes);
  await storage.read(location, writeTimeoutMs);
  return uploaded;
}

export async function storeAdminMedia(storage, kind, id, { bytes, version }) {
  if (!storage) {
    throw new MediaStorageError("La subida de imágenes requiere que Storage esté configurado en el servidor.");
  }
  const location = mediaLocation(kind, id, version);
  try {
    await storage.checkBucket(location);
    await putVerifiedMedia(storage, location, bytes);
    return location.path;
  } catch {
    throw new MediaStorageError("No se pudo guardar y verificar la imagen en Storage. Vuelve a intentarlo.");
  }
}

export async function readVerifiedMedia(storage, kind, id, version, storagePath) {
  if (!storage || !storagePath) return null;
  const location = mediaLocation(kind, id, version);
  if (storagePath !== location.path) return null;
  try {
    return await storage.read(location);
  } catch {
    return null;
  }
}
