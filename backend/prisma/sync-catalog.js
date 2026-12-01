import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import { prisma } from "../src/config/prisma.js";
import { CatalogError, demoProducts, officialCategories, validateOfficialCatalog } from "./catalog-data.js";
import { assertLocalDatabase, getLocalDatabaseName } from "./local-database.js";

const sourceFile = new URL("../../design-source/catalogo/catalogo-propuesto.json", import.meta.url);
const demoById = new Map(demoProducts.map((product) => [product.id, product]));

async function readOfficialCatalog() {
  let source;
  try {
    source = JSON.parse(await readFile(sourceFile, "utf8"));
  } catch {
    throw new CatalogError("No se pudo leer catalogo-propuesto.json como JSON válido.");
  }
  return validateOfficialCatalog(source);
}

async function syncCategories(db) {
  const saved = await db.category.findMany({
    where: { slug: { in: officialCategories.map(({ slug }) => slug) } },
  });
  const savedBySlug = new Map(saved.map((category) => [category.slug, category]));
  const ids = new Map();

  for (const category of officialCategories) {
    const existing = savedBySlug.get(category.slug);
    if (existing && existing.name !== category.name) {
      throw new CatalogError(`Conflicto en la categoría ${category.slug}. Revisa su nombre local.`);
    }
    const row = existing ?? await db.category.create({ data: category });
    ids.set(category.slug, row.id);
  }
  return ids;
}

function productFields({ id, categorySlug, ...fields }, categoryIds) {
  return { ...fields, categoryId: categoryIds.get(categorySlug) };
}

function matches(row, fields) {
  return Object.entries(fields).every(([key, value]) => row[key] === value);
}

async function syncCatalog(databaseName, products) {
  return prisma.$transaction(async (db) => {
    await assertLocalDatabase(db, databaseName);
    const categoryIds = await syncCategories(db);
    const saved = await db.product.findMany({
      where: { id: { in: products.map(({ id }) => id) } },
    });
    const savedById = new Map(saved.map((product) => [product.id, product]));
    const result = { created: 0, updated: 0 };

    for (const product of products) {
      const { id, name } = product;
      const official = productFields(product, categoryIds);
      const existing = savedById.get(id);
      if (!existing) {
        await db.product.create({ data: { id, ...official } });
        result.created += 1;
      } else if (!matches(existing, official)) {
        const demo = demoById.get(id);
        if (!demo || !matches(existing, productFields(demo, categoryIds))) {
          throw new CatalogError(`Conflicto en el producto ${name} (${id}). Revisa sus campos locales.`);
        }
        await db.product.update({ where: { id }, data: official });
        result.updated += 1;
      }
    }

    return result;
  }, { isolationLevel: "Serializable" });
}

dotenv.config({ quiet: true });

const databaseName = getLocalDatabaseName(process.env.DATABASE_URL, process.env.NODE_ENV);
if (!databaseName) {
  console.error("La carga oficial requiere una base PostgreSQL local de desarrollo o pruebas.");
  process.exitCode = 1;
} else {
  try {
    const products = await readOfficialCatalog();
    const { created, updated } = await syncCatalog(databaseName, products);
    console.log(`Catálogo oficial sincronizado. Productos creados: ${created}, actualizados: ${updated}.`);
  } catch (error) {
    if (error instanceof CatalogError) {
      console.error(error.message);
    } else if (error.code === "P2034" || error.code === "P2002") {
      console.error("La carga se revirtió por un conflicto de escritura. Revisa el catálogo local y vuelve a ejecutar.");
    } else {
      console.error("No se pudo sincronizar el catálogo oficial. Revisa el destino local y la migración.");
    }
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
