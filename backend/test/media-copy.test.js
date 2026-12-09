import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { copyMedia, previewMediaCopy } from "../prisma/media-copy.js";
import { createApp } from "../src/app.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";
import { prepareProductPhoto } from "../src/modules/catalog/product-presentation.js";
import { mediaLocation } from "../src/modules/media/media-location.js";
import { getConfiguredMediaStorage } from "../src/modules/media/supabase-media-storage.js";

import { listen, storageFixture, testKey } from "./support/media-storage.js";

const origin = "http://localhost:5173";
const makeImage = (background) =>
  sharp({ create: { width: 16, height: 12, channels: 3, background } }).png().toBuffer();

test("la simulación lista las dos rutas deterministas consultando solo ID y versión", async () => {
  const id = randomUUID();
  const version = "a".repeat(64);
  const db = {
    productPhoto: { async findMany({ select }) {
      assert.deepEqual(select, { productId: true, version: true });
      return [{ productId: id, version }];
    } },
    homeBanner: { async findMany({ select }) {
      assert.deepEqual(select, { id: true, imageVersion: true });
      return [{ id, imageVersion: version }];
    } },
  };
  const paths = [];
  assert.deepEqual(await previewMediaCopy(db, ({ bucket, path }) => paths.push(`${bucket}/${path}`)), { product: 1, banner: 1 });
  assert.deepEqual(paths, [`media-publica/productos/${id}/${version}.webp`, `media-privada/banners/${id}/${version}.webp`]);
});

test("configuración de Storage requiere secreto de servidor y URL del proyecto seleccionado", () => {
  const ref = "pruebasabcdefghijklmn".slice(0, 20);
  const settings = { SUPABASE_MEDIA_URL: `https://${ref}.supabase.co`, SUPABASE_MEDIA_SECRET_KEY: testKey };
  assert.ok(getConfiguredMediaStorage(settings, { projectRef: ref }));
  assert.equal(getConfiguredMediaStorage(settings, { projectRef: "a".repeat(20) }), null);
  assert.equal(getConfiguredMediaStorage({ ...settings, SUPABASE_MEDIA_SECRET_KEY: "sb_publishable_example" }), null);
});

const databaseUrl = process.env.PACHAMOLE_MEDIA_TEST_DATABASE_URL;
test("copia en ambos buckets, reintenta sin duplicar y preserva reemplazos de Administración", {
  skip: !databaseUrl && "Define PACHAMOLE_MEDIA_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const name = getLocalDatabaseName(databaseUrl, "test");
  assert.match(name ?? "", /^pachamole_test_media(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, name);
  assert.equal(await db.productPhoto.count(), 0);
  assert.equal(await db.homeBanner.count(), 0);

  const { storage, files, downloads, fail, onDownload, setPublicBucket } = await storageFixture(t);
  const api = await listen(t, createApp(undefined, db, { origin }, storage));
  const username = `media-${randomUUID()}`;
  const password = randomBytes(24).toString("base64url");
  await db.admin.create({ data: { username, active: true, passwordHash: await hashAdminPassword(password) } });
  const login = await fetch(api + "/api/admin/login", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ username, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("Set-Cookie").split(";")[0];
  const category = await db.category.create({ data: { slug: "media-demo", name: "Prueba" } });
  const red = await prepareProductPhoto(await makeImage("red"));
  const blueInput = await makeImage("blue");
  const blue = await prepareProductPhoto(blueInput);
  const greenInput = await makeImage("green");
  const green = await prepareProductPhoto(greenInput);
  const product = await db.product.create({
    data: { categoryId: category.id, name: "Producto prueba", priceMinor: 1500, active: true, available: true, photo: { create: red } },
  });
  const banner = await db.homeBanner.create({
    data: { productId: product.id, imageAlt: "Anuncio de prueba", position: 1, active: true, imageVersion: red.version, imageBytes: red.bytes },
  });
  const photo = () => db.productPhoto.findUniqueOrThrow({ where: { productId: product.id } });
  const bannerRow = () => db.homeBanner.findUniqueOrThrow({ where: { id: banner.id } });
  const photoUrl = (version) => `${api}/api/products/${product.id}/photo/${version}`;
  const bannerUrl = `${api}/api/home-banners/${banner.id}/image/${banner.imageVersion}`;
  const mediaKey = ({ bucket, path }) => `${bucket}/${path}`;
  const redDestination = mediaLocation("product", product.id, red.version);
  const bannerDestination = mediaLocation("banner", banner.id, banner.imageVersion);
  const redKey = mediaKey(redDestination);
  const bannerKey = mediaKey(bannerDestination);

  async function verifyImage(url, bytes) {
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(bytes));
  }

  async function replacePhoto(bytes, status = 200) {
    const form = new FormData();
    form.append("product", JSON.stringify({ productId: product.id }));
    form.append("photo", new Blob([bytes], { type: "image/png" }), "foto.png");
    const result = await fetch(api + "/api/admin/products", { method: "PATCH", headers: { Origin: origin, Cookie: cookie }, body: form });
    assert.equal(result.status, status);
    return result.json();
  }

  await storage.checkBuckets();
  setPublicBucket(false);
  await assert.rejects(storage.checkBuckets());
  setPublicBucket(true);

  fail(bannerKey);
  assert.deepEqual(await copyMedia(db, storage), { linked: 1, reused: 0, changed: 0, failed: 1 });
  assert.equal((await photo()).storagePath, redDestination.path);
  assert.equal((await bannerRow()).storagePath, null);
  assert.equal(files.size, 2);
  await verifyImage(bannerUrl, red.bytes);

  fail(null);
  assert.deepEqual(await copyMedia(db, storage), { linked: 0, reused: 2, changed: 0, failed: 0 });
  assert.equal(files.size, 2);
  assert.equal((await bannerRow()).storagePath, bannerDestination.path);
  const before = downloads.length;
  await verifyImage(photoUrl(red.version), red.bytes);
  await verifyImage(bannerUrl, red.bytes);
  assert.deepEqual(downloads.slice(before), [redKey, bannerKey]);

  fail(redKey);
  await verifyImage(photoUrl(red.version), red.bytes);
  fail(null);
  files.set(redKey, blue.bytes);
  await verifyImage(photoUrl(red.version), red.bytes);
  files.set(redKey, red.bytes);
  assert.deepEqual(Buffer.from((await photo()).bytes), red.bytes);

  const edited = await replacePhoto(blueInput);
  const blueDestination = mediaLocation("product", product.id, blue.version);
  assert.equal(edited.imageUrl, new URL(photoUrl(blue.version)).pathname);
  assert.equal((await photo()).storagePath, blueDestination.path);
  assert.deepEqual(files.get(mediaKey(blueDestination)), blue.bytes);
  await verifyImage(photoUrl(blue.version), blue.bytes);

  const greenDestination = mediaLocation("product", product.id, green.version);
  fail(mediaKey(greenDestination));
  const failure = await replacePhoto(greenInput, 503);
  assert.equal(failure.error.code, "MEDIA_STORAGE_UNAVAILABLE");
  assert.equal((await photo()).storagePath, blueDestination.path);
  assert.equal((await photo()).version, blue.version);
  await verifyImage(photoUrl(blue.version), blue.bytes);
  fail(null);

  // Representa una foto antigua sin referencia que cambia mientras la copia verifica el objeto.
  await db.productPhoto.update({ where: { productId: product.id }, data: { storagePath: null } });
  onDownload(async (key) => {
    if (key !== mediaKey(blueDestination)) return;
    onDownload(null);
    const latest = await replacePhoto(greenInput);
    assert.equal(latest.imageUrl, new URL(photoUrl(green.version)).pathname);
  });
  assert.deepEqual(await copyMedia(db, storage), { linked: 0, reused: 1, changed: 1, failed: 0 });
  assert.equal((await photo()).version, green.version);
  assert.equal((await photo()).storagePath, greenDestination.path);
  await verifyImage(photoUrl(green.version), green.bytes);
  assert.equal((await fetch(photoUrl(blue.version))).status, 404);

  assert.deepEqual(await copyMedia(db, storage, undefined, { bannerId: banner.id }),
    { linked: 0, reused: 1, changed: 0, failed: 0 });
  assert.equal(files.size, 4);
  assert.deepEqual(Buffer.from((await photo()).bytes), green.bytes);
  assert.deepEqual(Buffer.from((await bannerRow()).imageBytes), red.bytes);
  await db.homeBanner.update({ where: { id: banner.id }, data: { active: false } });
  const privateReads = downloads.length;
  assert.equal((await fetch(bannerUrl)).status, 404);
  assert.equal(downloads.length, privateReads);

  async function sendBanner(path, method, data, bytes, status) {
    const form = new FormData();
    form.append("banner", JSON.stringify(data));
    form.append("image", new Blob([bytes], { type: "image/png" }), "banner.png");
    const result = await fetch(api + path, { method, headers: { Origin: origin, Cookie: cookie }, body: form });
    assert.equal(result.status, status);
    return result.json();
  }

  const adminBannerUrl = "/api/admin/home-banners";
  const published = await sendBanner(adminBannerUrl, "POST",
    { productId: product.id, imageAlt: "Anuncio publicado", position: 2, active: true },
    await makeImage("red"), 201);
  const publishedRow = () => db.homeBanner.findUniqueOrThrow({ where: { id: published.bannerId } });
  const publishedLocation = mediaLocation("banner", published.bannerId, red.version);
  const publicUrl = api + published.imageUrl.replace("/admin/", "/");
  assert.equal((await publishedRow()).storagePath, publishedLocation.path);
  assert.deepEqual(files.get(mediaKey(publishedLocation)), red.bytes);
  await verifyImage(publicUrl, red.bytes);

  const updatedLocation = mediaLocation("banner", published.bannerId, blue.version);
  fail(mediaKey(updatedLocation));
  const bannerFailure = await sendBanner(`${adminBannerUrl}/${published.bannerId}`, "PATCH", {}, blueInput, 503);
  assert.equal(bannerFailure.error.code, "MEDIA_STORAGE_UNAVAILABLE");
  assert.equal((await publishedRow()).storagePath, publishedLocation.path);
  await verifyImage(publicUrl, red.bytes);

  fail(null);
  const updated = await sendBanner(`${adminBannerUrl}/${published.bannerId}`, "PATCH", {}, blueInput, 200);
  assert.equal((await publishedRow()).storagePath, updatedLocation.path);
  assert.notEqual(updated.imageUrl, published.imageUrl);
  await verifyImage(api + updated.imageUrl.replace("/admin/", "/"), blue.bytes);
});
