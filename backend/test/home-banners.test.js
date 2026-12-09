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
const adminPath = "/api/admin/home-banners";
const publicPath = "/api/home-banners";
const image = (background) =>
  sharp({ create: { width: 40, height: 20, channels: 3, background } }).png().toBuffer();

async function startApi(t, db, storage = null) {
  const server = createApp(undefined, db, { origin }, storage).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
}

function writeJson(api, path, body, cookie, method = "PATCH") {
  return api(path, {
    method, headers: { Origin: origin, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
}

function upload(api, path, method, body, bytes, cookie) {
  const form = new FormData();
  form.append("banner", JSON.stringify(body));
  form.append("image", new Blob([bytes], { type: "image/png" }), "banner.png");
  return api(path, { method, body: form, headers: { Origin: origin, ...(cookie && { Cookie: cookie }) } });
}

async function expectError(response, status, field) {
  assert.equal(response.status, status);
  if (field) assert.ok((await response.json()).error.details.some((detail) => detail.field === field));
}

test("publicidad administrativa protege sus rutas y valida la carga antes de escribir", async (t) => {
  const cookie = `pachamole_admin_session=${randomBytes(32).toString("base64url")}`;
  const api = await startApi(t, {
    adminSession: { findUnique: async () => ({
      adminId: randomUUID(), lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
    }) },
    $transaction: () => assert.fail("Entrada inválida recibida en la transacción"),
  });
  const bannerId = randomUUID();
  const valid = { productId: randomUUID(), imageAlt: "Anuncio", position: 1, active: true };
  const photo = await image("red");
  await expectError(await api(adminPath), 401);
  await expectError(await api(`${adminPath}/${bannerId}/image/${"0".repeat(64)}`), 401);
  await expectError(await writeJson(api, `${adminPath}/${bannerId}`, { active: false }), 401);
  await expectError(await upload(api, adminPath, "POST", valid, photo), 401);
  await expectError(await api(`${adminPath}/${bannerId}`, {
    method: "PATCH", headers: { Cookie: cookie, Origin: "http://localhost:5174" },
  }), 403);
  await expectError(await writeJson(api, adminPath, valid, cookie, "POST"), 422, "image");
  await expectError(await upload(api, adminPath, "POST", { ...valid, productId: "url" }, photo, cookie), 422, "productId");
  await expectError(await upload(api, adminPath, "POST", { ...valid, position: 0 }, photo, cookie), 422, "position");
  await expectError(await upload(api, adminPath, "POST", { ...valid, expectedPriceMinor: -1 }, photo, cookie), 422, "expectedPriceMinor");
  await expectError(await upload(api, adminPath, "POST", { ...valid, imageAlt: " " }, photo, cookie), 422, "imageAlt");
  await expectError(await upload(api, adminPath, "POST", valid, Buffer.alloc(2097153), cookie), 413);
  await expectError(await upload(api, adminPath, "POST", valid, Buffer.from("<svg/>"), cookie), 415);
});

const databaseUrl = process.env.PACHAMOLE_HOME_BANNERS_TEST_DATABASE_URL;
test("PostgreSQL conserva el producto, el orden y el arte, y oculta anuncios que ya no aplican", {
  skip: !databaseUrl && "Define PACHAMOLE_HOME_BANNERS_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const name = getLocalDatabaseName(databaseUrl, "test");
  assert.match(name ?? "", /^pachamole_test_publicidad(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, name);
  assert.equal(await db.homeBanner.count(), 0, "La base de prueba debe empezar sin anuncios");
  const { storage } = await storageFixture(t);
  const api = await startApi(t, db, storage);

  const username = `banners-${randomUUID()}`;
  const password = randomBytes(24).toString("base64url");
  await db.admin.create({ data: { username, active: true, passwordHash: await hashAdminPassword(password) } });
  const login = await writeJson(api, "/api/admin/login", { username, password }, null, "POST");
  assert.equal(login.status, 200);
  const cookie = login.headers.get("Set-Cookie").split(";")[0];
  const category = await db.category.create({ data: { slug: `banners-${randomUUID()}`, name: "Combos demo" } });
  const available = { categoryId: category.id, active: true, available: true, priceMinor: 1500 };
  const first = await db.product.create({ data: { ...available, name: "Producto inicial" } });
  const second = await db.product.create({ data: { ...available, name: "Nuevo destino" } });
  const red = await image("red");
  const blue = await image("blue");
  const data = { productId: first.id, imageAlt: "  Arte rojo  ", position: 2, active: true, expectedPriceMinor: 1500 };

  await expectError(await upload(api, adminPath, "POST", { ...data, productId: randomUUID() }, red, cookie), 422, "productId");
  const created = await upload(api, adminPath, "POST", data, red, cookie);
  assert.equal(created.status, 201);
  const initial = await created.json();
  assert.equal(initial.imageAlt, "Arte rojo");
  assert.equal(initial.product.name, first.name);
  const secondResult = await upload(api, adminPath, "POST",
    { productId: second.id, imageAlt: "Segundo anuncio", position: 1, active: true }, blue, cookie);
  assert.equal(secondResult.status, 201);
  const other = await secondResult.json();
  const list = async (query = "") => {
    const response = await api(publicPath + query);
    assert.equal(response.status, 200);
    return response.json();
  };
  const publicImage = (banner) => banner.imageUrl.replace("/api/admin/", "/api/");
  assert.deepEqual(await list("?limit=1"), {
    banners: [{ bannerId: other.bannerId, productId: second.id, imageAlt: "Segundo anuncio", imageUrl: publicImage(other), expectedPriceMinor: null }],
    nextOffset: 1,
  });
  const firstPhoto = await api(publicImage(initial));
  assert.equal(firstPhoto.headers.get("Content-Type"), "image/webp");
  assert.equal((await sharp(Buffer.from(await firstPhoto.arrayBuffer())).metadata()).format, "webp");
  const writePath = `${adminPath}/${initial.bannerId}`;
  const edited = await upload(api, writePath, "PATCH",
    { productId: second.id, position: 1, imageAlt: "Arte azul" }, blue, cookie);
  assert.equal(edited.status, 200);
  const latest = await edited.json();
  assert.equal(latest.productId, second.id);
  assert.notEqual(latest.imageUrl, initial.imageUrl);
  await expectError(await api(publicImage(initial)), 404);
  assert.equal((await writeJson(api, `${adminPath}/${other.bannerId}`, { position: 2 }, cookie)).status, 200);
  assert.deepEqual((await list()).banners.map(({ bannerId }) => bannerId), [initial.bannerId, other.bannerId]);

  await db.product.update({ where: { id: second.id }, data: { priceMinor: 1600 } });
  assert.deepEqual(await list("?limit=1"), { banners: [], nextOffset: 1 });
  await expectError(await api(publicImage(latest)), 404);
  assert.equal((await api(latest.imageUrl, { headers: { Cookie: cookie } })).status, 200);
  assert.equal((await writeJson(api, writePath, { expectedPriceMinor: null }, cookie)).status, 200);
  assert.equal((await api(publicImage(latest))).status, 200);
  await db.product.update({ where: { id: second.id }, data: { available: false } });
  assert.deepEqual((await list()).banners, []);
  await expectError(await api(publicImage(latest)), 404);
  await db.product.update({ where: { id: second.id }, data: { available: true, active: false } });
  assert.deepEqual((await list()).banners, []);
  await db.product.update({ where: { id: second.id }, data: { active: true } });

  assert.equal((await writeJson(api, writePath, { active: false }, cookie)).status, 200);
  assert.deepEqual((await list()).banners.map(({ bannerId }) => bannerId), [other.bannerId]);
  await expectError(await api(publicImage(latest)), 404);
  const admin = await api(adminPath, { headers: { Cookie: cookie } });
  assert.equal(admin.headers.get("Cache-Control"), "no-store");
  assert.equal((await admin.json()).banners[0].active, false);
});
