import dotenv from "dotenv";
import { prisma } from "../src/config/prisma.js";
import { runCatalogSync } from "./catalog-sync.js";
import { assertLocalDatabase, getLocalDatabaseName } from "./local-database.js";

dotenv.config({ quiet: true });

const databaseName = getLocalDatabaseName(process.env.DATABASE_URL, process.env.NODE_ENV);
if (!databaseName) {
  console.error("La carga oficial requiere una base PostgreSQL local de desarrollo o pruebas.");
  process.exitCode = 1;
} else {
  await runCatalogSync(prisma, (db) => assertLocalDatabase(db, databaseName), "local");
}
