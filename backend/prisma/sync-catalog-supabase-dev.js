import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { runCatalogSync } from "./catalog-sync.js";
import { assertSupabaseCatalogSession, getSupabaseCatalogTarget } from "./supabase-catalog-target.js";

dotenv.config({ quiet: true });

const [flag, projectRef, ...extra] = process.argv.slice(2);
if (flag !== "--project-ref" || !projectRef || extra.length) {
  console.error("Indica el proyecto de desarrollo con db:catalog:sync:supabase-dev --project-ref <referencia>.");
  process.exitCode = 1;
} else {
  const target = getSupabaseCatalogTarget(process.env.DATABASE_URL, projectRef, process.env.NODE_ENV);
  if (!target) {
    console.error("La carga requiere una DATABASE_URL válida para el proyecto Supabase de desarrollo indicado. Revisa la referencia, TLS, el esquema y NODE_ENV.");
    process.exitCode = 1;
  } else {
    const prisma = new PrismaClient({
      datasourceUrl: target.datasourceUrl,
      transactionOptions: { timeout: 30000 },
    });
    await runCatalogSync(prisma, (db) => assertSupabaseCatalogSession(db, target.role), "de Supabase de desarrollo");
  }
}
