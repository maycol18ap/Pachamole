import { readFile } from "node:fs/promises";
import { prepareProductPhoto } from "../src/modules/catalog/product-presentation.js";
import { CatalogError, demoProducts, officialCategories, validateOfficialCatalog } from "./catalog-data.js";

const sourceFile = new URL("../../design-source/catalogo/catalogo-propuesto.json", import.meta.url);
const demoById = new Map(demoProducts.map((product) => [product.id, product]));

async function readOfficialCatalog() {
  let source;
  try {
    source = JSON.parse(await readFile(sourceFile, "utf8"));
  } catch {
    throw new CatalogError("No se pudo leer catalogo-propuesto.json como JSON válido.");
  }
  const products = validateOfficialCatalog(source);
  const entries = [];
  for (const [index, product] of products.entries()) {
    const { foto, descripcion } = source.productos[index];
    const description = typeof descripcion === "string" ? descripcion.trim() : "";
    if (!description || description.length > 500 || description.includes("\0")) {
      throw new CatalogError(`Descripción inválida para ${product.name}.`);
    }
    if (typeof foto !== "string" || !/^[a-z0-9_-]+\.webp$/.test(foto) || foto.trim() !== foto) {
      throw new CatalogError(`Nombre de foto inválido para ${product.name}.`);
    }
    const input = await readFile(new URL(`imagenes/${foto}`, sourceFile)).catch(() => null);
    const photo = input && await prepareProductPhoto(input, "webp");
    if (!photo) throw new CatalogError(`Foto WebP ausente o inválida para ${product.name} (${foto}).`);
    entries.push({ product, description, photo });
  }
  return entries;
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
      throw new CatalogError(`Conflicto en la categoría ${category.slug}. Revisa el nombre registrado.`);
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

async function syncCatalog(prisma, assertTarget, entries) {
  return prisma.$transaction(async (db) => {
    await assertTarget(db);
    const categoryIds = await syncCategories(db);
    const saved = await db.product.findMany({
      where: { id: { in: entries.map(({ product }) => product.id) } },
      include: { photo: { select: { productId: true } } },
    });
    const savedById = new Map(saved.map((product) => [product.id, product]));
    const result = { created: 0, updated: 0 };

    for (const { product, description, photo } of entries) {
      const { id, name } = product;
      const official = productFields(product, categoryIds);
      const existing = savedById.get(id);
      if (!existing) {
        await db.product.create({ data: { id, ...official, description, photo: { create: photo } } });
        result.created += 1;
        continue;
      }

      const data = {};
      if (!matches(existing, official)) {
        const demo = demoById.get(id);
        if (!demo || !matches(existing, productFields(demo, categoryIds))) {
          throw new CatalogError(`Conflicto en el producto ${name} (${id}). Revisa los campos registrados.`);
        }
        Object.assign(data, official);
      }
      if (!existing.photo) {
        data.photo = { create: photo };
        if (existing.description === null) data.description = description;
      }
      if (Object.keys(data).length > 0) {
        await db.product.update({ where: { id }, data });
        result.updated += 1;
      }
    }

    return result;
  }, { isolationLevel: "Serializable" });
}

export async function runCatalogSync(prisma, assertTarget, targetLabel) {
  try {
    const products = await readOfficialCatalog();
    const { created, updated } = await syncCatalog(prisma, assertTarget, products);
    console.log(`Catálogo oficial sincronizado. Productos creados: ${created}, actualizados: ${updated}.`);
  } catch (error) {
    if (error instanceof CatalogError) {
      console.error(error.message);
    } else if (error.code === "P2034" || error.code === "P2002") {
      console.error(`La carga se revirtió por un conflicto de escritura. Revisa el catálogo ${targetLabel} y vuelve a ejecutar.`);
    } else {
      console.error(`No se pudo sincronizar el catálogo oficial. Revisa el destino ${targetLabel} y la migración.`);
    }
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
