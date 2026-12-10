import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { copyMedia, previewMediaCopy } from "./media-copy.js";
import { assertSupabaseCatalogSession, getSupabaseCatalogTarget } from "./supabase-catalog-target.js";
import { productIdPattern } from "../src/modules/catalog/product-presentation.js";
import { getConfiguredMediaStorage } from "../src/modules/media/supabase-media-storage.js";

dotenv.config({ quiet: true });

async function main() {
  const [flag, projectRef, ...args] = process.argv.slice(2);
  const mode = ["--dry-run", "--apply"].includes(args[0]) ? args.shift() : "--dry-run";
  const bannerId = args.length === 2 && args[0] === "--banner-id" && args[1].length === 36
    && productIdPattern.test(args[1]) ? args[1] : undefined;
  if (flag !== "--project-ref" || !projectRef || (args.length > 0 && !bannerId)) {
    console.error("Uso: media:copy:supabase-dev --project-ref <referencia> [--dry-run | --apply] [--banner-id <UUID>]");
    return 1;
  }

  const target = getSupabaseCatalogTarget(process.env.DATABASE_URL, projectRef, process.env.NODE_ENV);
  if (!target) {
    console.error("Revisa DATABASE_URL, la referencia del proyecto de desarrollo, TLS y NODE_ENV.");
    return 1;
  }

  const apply = mode === "--apply";
  const storage = apply && getConfiguredMediaStorage(process.env, { projectRef, timeoutMs: 15_000 });
  if (apply && !storage) {
    console.error("Configura SUPABASE_MEDIA_URL para ese proyecto y una SUPABASE_MEDIA_SECRET_KEY del backend.");
    return 1;
  }

  const db = new PrismaClient({ datasourceUrl: target.datasourceUrl });
  let stage = "conexión";
  try {
    await assertSupabaseCatalogSession(db, target.role);
    if (bannerId && !await db.homeBanner.findUnique({ where: { id: bannerId }, select: { id: true } })) {
      console.error("El banner indicado no existe.");
      return 1;
    }
    if (!apply) {
      stage = "inventario";
      const counts = await previewMediaCopy(db, ({ bucket, path }) => console.log(`${bucket}/${path}`), { bannerId });
      console.log(`Simulación: ${counts.product} fotos, ${counts.banner} banners, ${counts.product + counts.banner} imágenes.`);
      return 0;
    }

    stage = "esquema de imágenes";
    await db.productPhoto.findFirst({ select: { storagePath: true } });
    await db.homeBanner.findFirst({ select: { storagePath: true } });
    stage = "buckets de Storage";
    await storage.checkBuckets();
    stage = "copia";
    const labels = { linked: "Copiado", reused: "Verificado", changed: "Original cambiado", failed: "Pendiente" };
    const counts = await copyMedia(db, storage, ({ bucket, path }, status, detail) =>
      console.log(`${labels[status]} ${bucket}/${path}${detail ? `: ${detail}` : ""}`), { bannerId });
    console.log(`Resultado: ${counts.linked} copias nuevas, ${counts.reused} copias reutilizadas, ${counts.changed} cambios concurrentes, ${counts.failed} fallos.`);
    return counts.failed || counts.changed ? 1 : 0;
  } catch (error) {
    const code = error?.code ?? error?.errorCode;
    const context = /^P\d{4}$/.test(code ?? "") ? ` (${code})`
      : /certificate/i.test(error?.message ?? "") ? " (certificado TLS)" : "";
    console.error(`Falló la etapa de ${stage}${context}. Revisa la configuración de ese entorno.`);
    return 1;
  } finally {
    await db.$disconnect();
  }
}

process.exitCode = await main();
