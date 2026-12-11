import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";
import { storageFixture } from "./support/media-storage.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";

const origin = "http://localhost:5173";
const validProduct = { name: "Producto demo", categorySlug: "snacks", priceMinor: 1400, active: true, available: true };
const emptyPresentation = { description: null, imageAlt: null, imageUrl: null };

async function startApi(t, db, storage = null) {
  const server = createApp(undefined, db, { origin }, storage).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, options);
}

function send(api, method, body, { cookie, requestOrigin = origin, path = "/admin/products" } = {}) {
  return api(path, {
    method,
    headers: { Origin: requestOrigin, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
}

async function expectError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const { error } = await response.json();
  assert.equal(error.code, code);
  return error;
}

test("alta y edición de productos exigen origen permitido y sesión", async (t) => {
  const api = await startApi(t, {});
  await expectError(await api("/admin/products"), 401, "ADMIN_SESSION_REQUIRED");
  for (const method of ["POST", "PATCH"]) {
    await expectError(await send(api, method, {}), 401, "ADMIN_SESSION_REQUIRED");
    await expectError(await send(api, method, {}, { requestOrigin: "http://localhost:5174" }),
      403, "ADMIN_ORIGIN_FORBIDDEN");
  }
});

test("valida los datos de productos antes de iniciar la escritura", async (t) => {
  const api = await startApi(t, {
    adminSession: { findUnique: async () => ({
      adminId: randomUUID(), lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
    }) },
    $transaction: () => assert.fail("Una entrada inválida no debe iniciar una transacción"),
  });
  const cookie = `pachamole_admin_session=${randomBytes(32).toString("base64url")}`;
  const productId = randomUUID();
  for (const [method, body, field] of [
    ["POST", [], "body"],
    ["POST", { ...validProduct, name: " " }, "name"],
    ["POST", { ...validProduct, name: "a".repeat(101) }, "name"],
    ["POST", { ...validProduct, name: "a\0b" }, "name"],
    ["POST", { ...validProduct, categorySlug: "" }, "categorySlug"],
    ["POST", { ...validProduct, active: undefined }, "active"],
    ["POST", { ...validProduct, productId }, "body"],
    ...[-1, 1.5, "1400", 2_147_483_648].map((priceMinor) => ["POST", { ...validProduct, priceMinor }, "priceMinor"]),
    ["PATCH", { available: false }, "productId"],
    ["PATCH", { productId: "producto", available: false }, "productId"],
    ["PATCH", { productId }, "body"],
    ["PATCH", { productId, categoryId: randomUUID(), available: false }, "body"],
    ["PATCH", { productId, available: "false" }, "available"],
    ["PATCH", { productId, active: null }, "active"],
  ]) {
    const response = await send(api, method, body, { cookie });
    const error = await expectError(response, 422, "VALIDATION_ERROR");
    assert.ok(error.details.some((detail) => detail.field === field), field);
  }
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_TEST_DATABASE_URL;
test("PostgreSQL guarda alta y edición autenticadas y refleja activo y agotado en el catálogo público", {
  skip: !databaseUrl && "Define PACHAMOLE_ADMIN_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const name = getLocalDatabaseName(databaseUrl, "test");
  assert.match(name ?? "", /^pachamole_test_admin(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, name);

  const { storage } = await storageFixture(t);
  const api = await startApi(t, db, storage);
  const username = `catalogo-${randomUUID()}`;
  const password = randomBytes(24).toString("base64url");
  await db.admin.create({ data: { username, active: true, passwordHash: await hashAdminPassword(password) } });
  const categories = await Promise.all(["snacks", "combos"].map((slug) =>
    db.category.upsert({ where: { slug }, create: { slug, name: slug }, update: {} })));

  const login = await send(api, "POST", { username, password }, { path: "/admin/login" });
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { authenticated: true });
  const [cookie] = login.headers.get("Set-Cookie").split(";");
  const options = { cookie };

  const absentCategory = await send(api, "POST", { ...validProduct, categorySlug: randomUUID() }, options);
  const error = await expectError(absentCategory, 422, "VALIDATION_ERROR");
  assert.equal(error.details[0].field, "categorySlug");

  const created = await send(api, "POST", { ...validProduct, name: "  Producto demo  " }, options);
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("Cache-Control"), "no-store");
  const { productId, ...product } = await created.json();
  assert.match(productId, /^[\da-f-]{36}$/i);
  assert.deepEqual(product, { ...validProduct, ...emptyPresentation });
  const persisted = () => db.product.findUniqueOrThrow({ where: { id: productId } });
  const initial = await persisted();
  assert.equal(initial.categoryId, categories[0].id);

  const patch = (fields, credentials) => send(api, "PATCH", { productId, ...fields }, credentials);
  await expectError(await patch({ available: false }), 401, "ADMIN_SESSION_REQUIRED");
  await expectError(await patch({ available: false }, { cookie, requestOrigin: "http://localhost:5174" }),
    403, "ADMIN_ORIGIN_FORBIDDEN");
  assert.deepEqual(await persisted(), initial);
  await expectError(await patch({ productId: randomUUID(), available: false }, options), 404, "NOT_FOUND");

  const edit = { name: "Demo editado", categorySlug: "combos", priceMinor: 0, available: false };
  const edited = await patch(edit, options);
  assert.equal(edited.status, 200);
  assert.deepEqual(await edited.json(), { ...validProduct, ...edit, ...emptyPresentation, productId });
  assert.equal((await persisted()).categoryId, categories[1].id);

  async function publicProduct() {
    let offset = 0;
    while (offset !== null) {
      const catalog = await api(`/products?limit=100&offset=${offset}`);
      assert.equal(catalog.status, 200);
      const { products, nextOffset } = await catalog.json();
      const match = products.find((entry) => entry.productId === productId);
      if (match) return match;
      offset = nextOffset;
    }
  }

  assert.deepEqual(await publicProduct(), {
    productId, name: edit.name, category: { slug: "combos", name: categories[1].name }, priceMinor: 0, available: false,
    ...emptyPresentation,
  });

  function upload(changes, buffer, credentials = {}) {
    const body = new FormData();
    body.append("product", JSON.stringify(changes));
    body.append("photo", new Blob([buffer], { type: "image/png" }), "producto.png");
    return api("/admin/products", {
      method: "PATCH", headers: { Origin: origin, ...credentials }, body,
    });
  }

  const makeImage = (background) =>
    sharp({ create: { width: 12, height: 12, channels: 3, background } }).png().toBuffer();
  const firstImage = await makeImage("red");
  const presentation = { description: "Ficha de prueba", imageAlt: "Foto de prueba" };
  await expectError(await upload({ productId }, firstImage), 401, "ADMIN_SESSION_REQUIRED");
  await expectError(await upload({ productId }, Buffer.alloc(2 * 1024 * 1024 + 1), { Cookie: cookie }),
    413, "PAYLOAD_TOO_LARGE");
  await expectError(await upload({ productId, ...presentation }, Buffer.from("archivo inválido"), { Cookie: cookie }),
    415, "UNSUPPORTED_MEDIA_TYPE");
  assert.equal((await persisted()).description, null);
  assert.equal(await db.productPhoto.count({ where: { productId } }), 0);

  const photoEdit = await upload({ productId, ...presentation }, firstImage, { Cookie: cookie });
  assert.equal(photoEdit.status, 200);
  const firstPhoto = await photoEdit.json();
  assert.equal(firstPhoto.description, presentation.description);
  assert.equal(firstPhoto.imageAlt, presentation.imageAlt);
  assert.match(firstPhoto.imageUrl, new RegExp(`^/api/products/${productId}/photo/[0-9a-f]{64}$`));
  assert.equal((await publicProduct()).imageUrl, firstPhoto.imageUrl);
  const firstDelivery = await api(firstPhoto.imageUrl.slice(4));
  assert.equal(firstDelivery.headers.get("Content-Type"), "image/webp");
  assert.equal(firstDelivery.status, 200);
  const { format } = await sharp(Buffer.from(await firstDelivery.arrayBuffer())).metadata();
  assert.equal(format, "webp");

  const photoReplacement = await upload({ productId }, await makeImage("blue"), { Cookie: cookie });
  assert.equal(photoReplacement.status, 200);
  const latest = await photoReplacement.json();
  assert.notEqual(latest.imageUrl, firstPhoto.imageUrl);
  assert.equal(latest.description, presentation.description);
  assert.equal(await db.productPhoto.count({ where: { productId } }), 1);
  assert.equal((await api(firstPhoto.imageUrl.slice(4))).status, 404);

  const adminList = await api("/admin/products?limit=100", { headers: { Cookie: cookie } });
  assert.equal(adminList.status, 200);
  const { products, categories: listedCategories } = await adminList.json();
  assert.ok(listedCategories.some(({ slug }) => slug === "combos"));
  assert.deepEqual(products.find((row) => row.productId === productId), latest);
  const deactivated = await patch({ active: false, available: true }, options);
  assert.equal(deactivated.status, 200);
  assert.deepEqual(await deactivated.json(), { ...latest, active: false, available: true });
  assert.equal(await publicProduct(), undefined);
});
