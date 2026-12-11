import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import source from "../../design-source/catalogo/catalogo-propuesto.json" with { type: "json" };
import { demoProducts, validateOfficialCatalog } from "../prisma/catalog-data.js";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { assertSupabaseCatalogSession, getSupabaseCatalogTarget } from "../prisma/supabase-catalog-target.js";
import { createApp } from "../src/app.js";

const backend = new URL("../", import.meta.url);
const localUrl = "postgresql://usuario_ficticio:clave_ficticia@127.0.0.1/pachamole_test?schema=pachamole";
const projectRef = "pachamoledevficticio";
const supabaseScript = "db:catalog:sync:supabase-dev";
const directUrl = `postgresql://rol_app:clave_ficticia@db.${projectRef}.supabase.co:5432/postgres?schema=pachamole&sslmode=require`;
const poolerUrl = `postgresql://rol_app.${projectRef}:clave_ficticia@aws-0-region-ficticia.pooler.supabase.com:5432/postgres?schema=pachamole&sslmode=require`;
const originarioId = "8507c03c-a41e-4451-b32a-21821d56b728";
const comboId = "dd69a7ac-1fe0-4ae6-882b-19c0028c2272";

function runCommand(databaseUrl, script = "db:catalog:sync", nodeEnv = "test", args = []) {
  const result = spawnSync("pnpm", ["--silent", "run", script, ...args], {
    cwd: backend,
    env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: nodeEnv },
    encoding: "utf8",
    timeout: 15000,
  });
  assert.ifError(result.error);
  return result;
}

function assertSync(result, created, updated) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.ok(result.stdout.includes(`Productos creados: ${created}, actualizados: ${updated}.`));
}

test("la carga oficial rechaza destinos no locales y NODE_ENV de producción sin exponer la URL", () => {
  for (const [url, nodeEnv] of [
    [localUrl.replace("127.0.0.1", "db.example.invalid"), "test"],
    [localUrl.replace("pachamole_test", "pachamole_prod"), "test"],
    [localUrl.replace("schema=pachamole", "schema=public"), "test"],
    [`${localUrl}&host=db.example.invalid`, "test"],
    [localUrl, "production"],
  ]) {
    const result = runCommand(url, "db:catalog:sync", nodeEnv);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "La carga oficial requiere una base PostgreSQL local de desarrollo o pruebas.");
  }
});

test("la carga local sigue rechazando Supabase aunque se indique la referencia", () => {
  const result = runCommand(directUrl, "db:catalog:sync", "development", ["--project-ref", projectRef]);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr.trim(), "La carga oficial requiere una base PostgreSQL local de desarrollo o pruebas.");
});

test("la configuración Supabase vincula la referencia y verifica TLS en la URL usada por Prisma", () => {
  for (const [url, expectedPgbouncer] of [
    [directUrl, null],
    [poolerUrl, null],
    [directUrl.replace(":5432", ":6543"), "true"],
    [poolerUrl.replace(":5432", ":6543") + "&pgbouncer=true&connection_limit=1", "true"],
  ]) {
    const target = getSupabaseCatalogTarget(url, projectRef, "development");
    assert.equal(target?.role, "rol_app");
    const sourceUrl = new URL(url);
    const prismaUrl = new URL(target.datasourceUrl);
    assert.equal(prismaUrl.host, sourceUrl.host);
    assert.equal(prismaUrl.username, sourceUrl.username);
    assert.equal(prismaUrl.password, sourceUrl.password);
    assert.equal(prismaUrl.searchParams.get("schema"), "pachamole");
    assert.equal(prismaUrl.searchParams.get("sslmode"), "require");
    assert.equal(prismaUrl.searchParams.get("sslaccept"), "strict");
    assert.equal(prismaUrl.searchParams.get("pgbouncer"), expectedPgbouncer);
  }
});

test("la configuración Supabase rechaza cambios de destino y parámetros ambiguos", () => {
  const otherRef = "otroficticioproyecto";
  for (const url of [
    localUrl,
    directUrl.replace(projectRef, otherRef),
    poolerUrl.replace(projectRef, otherRef),
    poolerUrl.replace(`.${projectRef}:`, ":"),
    poolerUrl.replace(`.${projectRef}:`, `.${otherRef}.${projectRef}:`),
    directUrl.replace("supabase.co:", "supabase.co.example.invalid:"),
    directUrl.replace(":5432", ":5433"),
    directUrl.replace("/postgres?", "/otra_base?"),
    directUrl.replace("schema=pachamole", "schema=public"),
    directUrl.replace("sslmode=require", "sslmode=prefer"),
    directUrl + "&sslaccept=accept_invalid_certs",
    directUrl + "&%68ost=db.example.invalid",
    directUrl + "&%73chema=public",
    directUrl + "&sslmode=disable",
  ]) {
    assert.equal(getSupabaseCatalogTarget(url, projectRef), null, url);
  }
  assert.equal(getSupabaseCatalogTarget(directUrl, undefined), null);
  assert.equal(getSupabaseCatalogTarget(directUrl, projectRef, "production"), null);
});

test("el comando Supabase rechaza referencias ausentes, destinos distintos y producción sin imprimir credenciales", () => {
  for (const [url, args, nodeEnv, message] of [
    [directUrl, [], "development", /Indica el proyecto/],
    [directUrl, ["--project-ref", "otro"], "development", /DATABASE_URL válida/],
    [directUrl, ["--project-ref", "otroficticioproyecto"], "development", /DATABASE_URL válida/],
    [directUrl, ["--project-ref", projectRef], "production", /DATABASE_URL válida/],
    [localUrl, ["--project-ref", projectRef], "development", /DATABASE_URL válida/],
  ]) {
    const result = runCommand(url, supabaseScript, nodeEnv, args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stderr, /clave_ficticia/);
  }
});

test("la transacción Supabase exige que la sesión corresponda a la base y al rol esperados", async () => {
  const expected = { name: "postgres", role: "rol_app" };
  const db = (session) => ({ $queryRaw: async () => [session] });
  await assertSupabaseCatalogSession(db(expected), expected.role);
  for (const session of [{ ...expected, name: "otra_base" }, { ...expected, role: "otro_rol" }, undefined]) {
    await assert.rejects(assertSupabaseCatalogSession(db(session), expected.role), /La sesión de PostgreSQL no coincide/);
  }
});

test("la fuente convierte precios en centavos y respeta los dos indicadores del menú", () => {
  const modified = structuredClone(source);
  Object.assign(modified.productos[0], { precioBs: 13.29, enMenuInicial: false, disponible: true });
  Object.assign(modified.productos[1], { precioBs: 21474836.47, enMenuInicial: true, disponible: false });
  const [first, second] = validateOfficialCatalog(modified);
  assert.deepEqual(first, {
    id: originarioId, categorySlug: "snacks", name: "El Originario",
    priceMinor: 1329, active: false, available: true,
  });
  assert.equal(second.priceMinor, 2147483647);
  assert.equal(second.active, true);
  assert.equal(second.available, false);
});

test("la validación rechaza una fuente incompleta, duplicados y campos inválidos", () => {
  assert.throws(() => validateOfficialCatalog({}), /arreglo productos/);
  assert.throws(() => validateOfficialCatalog({ productos: source.productos.slice(1) }), /Faltan productos/);
  assert.throws(() => validateOfficialCatalog({
    productos: [...source.productos, source.productos[0]],
  }), /Producto duplicado/);

  for (const [changes, message] of [
    [{ nombre: "Producto sin UUID" }, /UUID asignado/],
    [{ categoria: "desconocida" }, /Categoría inválida/],
    [{ precioConfirmado: false, enMenuInicial: false }, /Falta confirmar el precio/],
    [{ precioBs: "15" }, /precioBs inválido/],
    [{ precioBs: -1 }, /precioBs inválido/],
    [{ precioBs: 1.001 }, /precioBs inválido/],
    [{ precioBs: 21474836.48 }, /precioBs inválido/],
    [{ enMenuInicial: "sí" }, /deben ser booleanos/],
    [{ disponible: undefined }, /deben ser booleanos/],
  ]) {
    const [first, ...others] = source.productos;
    assert.throws(() => validateOfficialCatalog({
      productos: [{ ...first, ...changes }, ...others],
    }), message);
  }
});

async function useEmptyDatabase(t, databaseUrl) {
  const name = getLocalDatabaseName(databaseUrl, "test");
  assert.ok(name?.startsWith("pachamole_test"), "Usa una base local descartable pachamole_test y migrada");
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await db.$transaction(async (transaction) => {
    await assertLocalDatabase(transaction, name);
    for (const table of [transaction.product, transaction.category, transaction.university, transaction.order]) {
      assert.equal(await table.count(), 0, "La prueba requiere una base vacía");
    }
  });
  return db;
}

function readCatalog(db) {
  return db.$transaction([
    db.category.findMany({ orderBy: { slug: "asc" } }),
    db.product.findMany({ orderBy: { id: "asc" } }),
  ]);
}

function assertOfficialRows([categories, products]) {
  assert.deepEqual(categories.map(({ slug, name }) => [slug, name]), [
    ["combos", "Combos"], ["extras", "Extras"], ["refrescos", "Refrescos"], ["snacks", "Snacks"],
  ]);
  const categorySlugs = new Map(categories.map(({ id, slug }) => [id, slug]));
  assert.equal(products.length, 12);
  const expected = validateOfficialCatalog(source);
  const byId = new Map(products.map(({ categoryId, ...row }) => [
    row.id, { ...row, categorySlug: categorySlugs.get(categoryId) },
  ]));
  for (const row of expected) {
    const { descripcion } = source.productos.find(({ nombre }) => nombre === row.name);
    assert.deepEqual(byId.get(row.id), { ...row, description: descripcion, imageAlt: null });
  }
  for (const { id } of demoProducts) assert.ok(byId.has(id), id);
  assert.equal(byId.get(originarioId).priceMinor, 1500);
  assert.equal(byId.get(comboId).name, "Burrito al paso");
  assert.equal(byId.get(comboId).active, true);
  assert.equal(byId.get(comboId).available, true);
}

async function assertPublicCatalog(db) {
  const server = createApp(undefined, db).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/products`, {
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    const { products, nextOffset } = await response.json();
    assert.equal(nextOffset, null);
    assert.equal(products.length, 12);
    assert.deepEqual([...new Set(products.map(({ category }) => category.slug))].sort(), [
      "combos", "extras", "refrescos", "snacks",
    ]);
    const originario = products.find(({ productId }) => productId === originarioId);
    const combo = products.find(({ productId }) => productId === comboId);
    assert.deepEqual(originario, {
      productId: originarioId,
      name: "El Originario",
      category: { slug: "snacks", name: "Snacks" },
      priceMinor: 1500,
      available: true,
      description: source.productos.find(({ nombre }) => nombre === "El Originario").descripcion,
      imageAlt: null,
      imageUrl: originario.imageUrl,
    });
    assert.deepEqual(combo, {
      productId: comboId,
      name: "Burrito al paso",
      category: { slug: "combos", name: "Combos" },
      priceMinor: 3500,
      available: true,
      description: source.productos.find(({ nombre }) => nombre === "Burrito al paso").descripcion,
      imageAlt: null,
      imageUrl: combo.imageUrl,
    });
    for (const { imageUrl, productId } of products) {
      assert.match(imageUrl, new RegExp(`^/api/products/${productId}/photo/[0-9a-f]{64}$`));
      const photo = await fetch(`http://127.0.0.1:${server.address().port}${imageUrl}`);
      assert.equal(photo.status, 200);
      assert.equal(photo.headers.get("Content-Type"), "image/webp");
      assert.ok((await photo.arrayBuffer()).byteLength > 0);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const emptyUrl = process.env.PACHAMOLE_CATALOG_EMPTY_TEST_DATABASE_URL;
test("la carga oficial crea el catálogo desde cero y repetirla no cambia registros", {
  skip: !emptyUrl && "Define PACHAMOLE_CATALOG_EMPTY_TEST_DATABASE_URL",
}, async (t) => {
  const db = await useEmptyDatabase(t, emptyUrl);
  assertSync(runCommand(emptyUrl), 12, 0);
  const catalog = await readCatalog(db);
  assertOfficialRows(catalog);
  assertSync(runCommand(emptyUrl), 0, 0);
  assert.deepEqual(await readCatalog(db), catalog);
  await assertPublicCatalog(db);
  const photo = await db.productPhoto.findUniqueOrThrow({ where: { productId: originarioId } });
  await db.product.update({ where: { id: originarioId }, data: { description: "Edición de administración" } });
  assertSync(runCommand(emptyUrl), 0, 0);
  const edited = await db.product.findUniqueOrThrow({ where: { id: originarioId } });
  assert.equal(edited.description, "Edición de administración");
  assert.deepEqual(await db.productPhoto.findUniqueOrThrow({ where: { productId: originarioId } }), photo);
});

const demoUrl = process.env.PACHAMOLE_CATALOG_DEMO_TEST_DATABASE_URL;
test("la carga oficial sobre el demo revierte conflictos y conserva los UUID y el historial", {
  skip: !demoUrl && "Define PACHAMOLE_CATALOG_DEMO_TEST_DATABASE_URL",
}, async (t) => {
  const db = await useEmptyDatabase(t, demoUrl);
  const seed = runCommand(demoUrl, "db:seed");
  assert.equal(seed.status, 0, seed.stderr);
  const [demoCategories, seeded] = await readCatalog(db);
  assert.equal(seeded.length, 9);
  const demoCombo = seeded.find(({ id }) => id === comboId);
  assert.equal(demoCombo.name, "Nachos Pacha (Combo)");
  assert.equal(demoCombo.active, true);
  assert.equal(demoCombo.available, false);

  await db.category.update({ where: { slug: "refrescos" }, data: { name: "Bebidas locales" } });
  const editedCategory = await readCatalog(db);
  const rejectedCategory = runCommand(demoUrl);
  assert.equal(rejectedCategory.status, 1);
  assert.match(rejectedCategory.stderr, /Conflicto en la categoría refrescos/);
  assert.deepEqual(await readCatalog(db), editedCategory);
  await db.category.update({ where: { slug: "refrescos" }, data: { name: "Refrescos" } });

  const category = await db.category.create({ data: { slug: "local", name: "Categoría local" } });
  const product = await db.product.create({
    data: { categoryId: category.id, name: "Producto local", priceMinor: 123, active: false, available: true },
  });
  const university = await db.university.findUniqueOrThrow({ where: { slug: "udi" } });
  const order = await db.order.create({
    data: {
      universityId: university.id,
      publicId: "PM-PRUEBA-CATALOGO",
      trackingTokenHash: "token-ficticio-de-prueba",
      customerName: "Cliente ficticio",
      customerPhone: "70000000",
      deliveryReference: "Referencia de prueba",
      requestedFor: new Date("2026-12-10T16:00:00Z"),
      orderStatus: "cancelled",
      foodTotalMinor: 1400,
      items: {
        create: {
          productId: originarioId, productNameSnapshot: "El Originario",
          unitPriceMinor: 1400, quantity: 1, lineTotalMinor: 1400,
        },
      },
    },
    include: { items: true },
  });

  await db.product.update({ where: { id: comboId }, data: { priceMinor: 3600 } });
  const edited = await readCatalog(db);
  const rejected = runCommand(demoUrl);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Conflicto en el producto Burrito al paso \(dd69a7ac/);
  assert.deepEqual(await readCatalog(db), edited);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: comboId } })).priceMinor, 3600);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: originarioId } })).priceMinor, 1400);

  await db.product.update({ where: { id: comboId }, data: { priceMinor: demoCombo.priceMinor } });
  assertSync(runCommand(demoUrl), 3, 9);
  const [categories, products] = await readCatalog(db);
  assert.deepEqual(categories.filter((row) => demoCategories.some(({ id }) => id === row.id)), demoCategories);
  assertOfficialRows([
    categories.filter(({ id }) => id !== category.id),
    products.filter(({ id }) => id !== product.id),
  ]);
  assert.deepEqual(categories.find(({ id }) => id === category.id), category);
  assert.deepEqual(products.find(({ id }) => id === product.id), product);
  assert.deepEqual(await db.order.findUnique({ where: { id: order.id }, include: { items: true } }), order);
  assertSync(runCommand(demoUrl), 0, 0);
  assert.deepEqual(await readCatalog(db), [categories, products]);
  await assertPublicCatalog(db);
});
