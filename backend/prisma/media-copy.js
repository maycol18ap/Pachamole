import { matchesMediaVersion, mediaLocation } from "../src/modules/media/media-location.js";

import { putVerifiedMedia } from "../src/modules/media/supabase-media-storage.js";

const batchSize = 50;
const sources = [
  { kind: "product", model: "productPhoto", id: "productId", version: "version", bytes: "bytes" },
  { kind: "banner", model: "homeBanner", id: "id", version: "imageVersion", bytes: "imageBytes" },
];

async function* mediaInventory(db, bannerId) {
  for (const source of sources) {
    if (bannerId && source.kind !== "banner") continue;
    const table = db[source.model];
    let after;
    for (;;) {
      const rows = await table.findMany({
        where: bannerId ? { id: bannerId } : after ? { [source.id]: { gt: after } } : undefined,
        orderBy: { [source.id]: "asc" },
        take: batchSize,
        select: { [source.id]: true, [source.version]: true },
      });
      for (const row of rows) {
        const id = row[source.id];
        const version = row[source.version];
        const where = { [source.id]: id, [source.version]: version };
        yield { source, table, where, location: mediaLocation(source.kind, id, version) };
      }
      if (rows.length < batchSize) break;
      after = rows.at(-1)[source.id];
    }
  }
}

export async function previewMediaCopy(db, report = () => {}, { bannerId } = {}) {
  const counts = { product: 0, banner: 0 };
  for await (const { source, location } of mediaInventory(db, bannerId)) {
    counts[source.kind]++;
    report(location);
  }
  return counts;
}

export async function copyMedia(db, storage, report = () => {}, { bannerId } = {}) {
  const counts = { linked: 0, reused: 0, changed: 0, failed: 0 };
  for await (const { source, table, where, location } of mediaInventory(db, bannerId)) {
    let status;
    let detail;
    try {
      const original = await table.findUnique({ where, select: { [source.bytes]: true } });
      if (!original) {
        status = "changed";
      } else {
        const bytes = original[source.bytes];
        if (!matchesMediaVersion(bytes, location.version)) {
          throw new Error("Los bytes de PostgreSQL no coinciden con la versión.");
        }

        const uploaded = await putVerifiedMedia(storage, location, bytes);

        // Evita enlazar una copia si Administración cambió el original durante la transferencia.
        const updated = await table.updateMany({
          where: { ...where, [source.bytes]: { equals: bytes } },
          data: { storagePath: location.path },
        });
        status = updated.count === 0 ? "changed" : uploaded ? "linked" : "reused";
      }
    } catch (error) {
      status = "failed";
      detail = error instanceof Error && error.message === "Los bytes de PostgreSQL no coinciden con la versión."
        ? error.message : "No se pudo verificar la copia o guardar su referencia.";
    }
    counts[status]++;
    report(location, status, detail);
  }
  return counts;
}
