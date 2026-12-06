import dotenv from "dotenv";
import { parseArgs } from "node:util";
import { PrismaClient } from "@prisma/client";
import official from "../../design-source/catalogo/catalogo-propuesto.json" with { type: "json" };
import { normalizeAdminUsername } from "../src/modules/admin/admin-credentials.js";
import { appendCostVersion } from "../src/modules/costs/costs.service.js";
import { readCostReferences } from "../src/modules/costs/costs-xlsx.js";
import { validateOfficialCatalog } from "./catalog-data.js";
import { assertLocalDatabase, getLocalDatabaseName } from "./local-database.js";
import { assertSupabaseCatalogSession, getSupabaseCatalogTarget } from "./supabase-catalog-target.js";

async function importCosts(prisma, assertTarget, rows, apply, username) {
  const catalogIds = new Map(validateOfficialCatalog(official).map(({ id, name }) => [name, id]));
  const created = await prisma.$transaction(async (tx) => {
    await assertTarget(tx);
    const candidates = [];
    for (const row of rows) {
      if (!row.catalogName) {
        console.log(`${row.sheetName} → referencia privada sin producto asociado`);
        continue;
      }

      const id = catalogIds.get(row.catalogName);
      const product = await tx.product.findUnique({
        where: { id },
        select: { name: true, priceMinor: true, costSheet: { select: { currentVersionId: true } } },
      });
      if (product?.name !== row.catalogName) {
        console.log(`${row.sheetName} → ${row.catalogName} (${id}) · falta verificar el producto en la base`);
        continue;
      }
      // Consult history as well so a previous import can never be reapplied over manual work.
      const hasHistory = Boolean(product.costSheet) || await tx.productCostVersion.count({ where: { productId: id } }) > 0;
      candidates.push({ ...row, id, hasHistory });
      console.log(`${row.sheetName} → ${product.name} (${id}) · Excel Bs ${row.prepared.inputs.parameters.finalPrice} · catálogo Bs ${product.priceMinor / 100} · ${hasHistory ? "ficha existente" : "asociación candidata"}`);
    }

    if (!apply) {
      console.log("Vista previa. Para confirmar las asociaciones usa --apply --admin <usuario>.");
      return;
    }
    if (candidates.length !== rows.filter((row) => row.catalogName).length) {
      throw new Error("Verifica los nombres e IDs del catálogo oficial antes de confirmar.");
    }
    const actor = await tx.admin.findUnique({ where: { username, active: true }, select: { id: true, username: true } });
    if (!actor) throw new Error("El usuario administrativo indicado no está activo o no existe.");
    let created = 0;
    for (const row of candidates) {
      if (row.hasHistory) continue;
      await appendCostVersion(tx, row.id, null, actor, row.prepared, row.sheetName);
      created += 1;
    }
    return created;
  });
  if (apply) console.log(`Fichas iniciales guardadas: ${created}.`);
}

async function run() {
  const { values: { apply, admin, "project-ref": projectRef } } = parseArgs({
    options: { apply: { type: "boolean" }, admin: { type: "string" }, "project-ref": { type: "string" } },
  });
  const username = normalizeAdminUsername(admin);
  if (apply && !username) throw new Error("Indica --apply --admin <usuario administrativo activo>.");

  const { DATABASE_URL, NODE_ENV, COSTS_WORKBOOK_PATH } = process.env;
  const local = projectRef === undefined && getLocalDatabaseName(DATABASE_URL, NODE_ENV);
  const remote = projectRef && getSupabaseCatalogTarget(DATABASE_URL, projectRef, NODE_ENV);
  if (!local && !remote) {
    throw new Error("Usa una base local de desarrollo o indica un proyecto Supabase de desarrollo válido con --project-ref.");
  }
  if (!COSTS_WORKBOOK_PATH) throw new Error("Configura COSTS_WORKBOOK_PATH con una ruta privada al XLSX original.");

  const rows = await readCostReferences(COSTS_WORKBOOK_PATH);
  const prisma = new PrismaClient({
    datasourceUrl: remote?.datasourceUrl ?? DATABASE_URL,
    transactionOptions: { timeout: 30_000 },
  });
  const assertTarget = remote
    ? (tx) => assertSupabaseCatalogSession(tx, remote.role)
    : (tx) => assertLocalDatabase(tx, local);
  try {
    await importCosts(prisma, assertTarget, rows, apply, username);
  } finally {
    await prisma.$disconnect();
  }
}

try {
  dotenv.config({ quiet: true });
  await run();
} catch (error) {
  console.error(error.code || error.name === "ValidationError" ? "Falló la importación. Revisa el destino y el formato del libro." : error.message);
  process.exitCode = 1;
}
