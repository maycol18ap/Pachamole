import dotenv from "dotenv";
import { prisma } from "../src/config/prisma.js";
import { demoCategories, demoProducts } from "./catalog-data.js";
import { assertLocalDatabase, getLocalDatabaseName } from "./local-database.js";

const universities = [
  { slug: "udi", name: "UDI" },
  { slug: "univalle", name: "Univalle" },
  { slug: "ucebol", name: "UCEBOL" },
];

async function seed(databaseName) {
  await prisma.$transaction(async (db) => {
    await assertLocalDatabase(db, databaseName);

    await db.university.createMany({ data: universities, skipDuplicates: true });
    await db.category.createMany({ data: demoCategories, skipDuplicates: true });

    const savedCategories = await db.category.findMany({
      where: { slug: { in: demoCategories.map(({ slug }) => slug) } },
      select: { id: true, slug: true },
    });
    const categoryIds = new Map(savedCategories.map(({ id, slug }) => [slug, id]));
    const products = demoProducts.map(({ categorySlug, ...product }) => ({
      ...product,
      categoryId: categoryIds.get(categorySlug),
    }));

    await db.product.createMany({ data: products, skipDuplicates: true });
  });
}

dotenv.config({ quiet: true });

const databaseName = getLocalDatabaseName(process.env.DATABASE_URL, process.env.NODE_ENV);
if (!databaseName) {
  console.error("El seed requiere una base PostgreSQL local de desarrollo o pruebas.");
  process.exitCode = 1;
} else {
  try {
    await seed(databaseName);
    console.log("Catálogo de prueba cargado en PostgreSQL local.");
  } catch {
    console.error("No se pudo cargar el catálogo de prueba. Revisa el destino local y la migración.");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
