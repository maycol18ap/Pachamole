import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readdir, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";

const origin = "http://localhost:5173";
const cookieName = "pachamole_admin_session";

async function startApi(t, db) {
  const server = createApp(undefined, db, { origin }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, options);
}

test("la guarda de sesión protege el listado y la descarga", async (t) => {
  const api = await startApi(t, {});
  for (const path of ["/admin/orders", `/admin/orders/${randomUUID()}/receipts/${randomUUID()}`]) {
    const response = await api(path);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal((await response.json()).error.code, "ADMIN_SESSION_REQUIRED");
  }
});

test("valida vistas, estados y paginación antes de consultar pedidos", async (t) => {
  const api = await startApi(t, { adminSession: { findUnique: async () => ({
    adminId: randomUUID(), lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
  }) } });
  const headers = { Cookie: `${cookieName}=${randomBytes(32).toString("base64url")}` };
  for (const [query, field] of [
    ["view=all", "view"], ["view=active&view=history", "view"], ["orderStatus=verified", "orderStatus"],
    ["paymentStatus=preparing", "paymentStatus"], ["paymentStatus=pending&paymentStatus=issue", "paymentStatus"],
    ["limit=101", "limit"], ["limit=0", "limit"], ["offset=-1", "offset"],
    ["offset=9007199254740992", "offset"], ["offset=0&offset=1", "offset"],
  ]) {
    const response = await api(`/admin/orders?${query}`, { headers });
    assert.equal(response.status, 422);
    const { error } = await response.json();
    assert.equal(error.code, "VALIDATION_ERROR");
    assert.equal(error.details[0].field, field);
  }
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_TEST_DATABASE_URL;
test("PostgreSQL filtra y pagina la cola y sirve únicamente los comprobantes del pedido solicitado", {
  skip: !databaseUrl && "Define PACHAMOLE_ADMIN_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, "test");
  assert.match(databaseName ?? "", /^pachamole_test_admin(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, databaseName);

  const directory = await mkdtemp(join(tmpdir(), "pachamole-admin-orders-"));
  const oldDirectory = process.env.RECEIPT_STORAGE_DIR;
  process.env.RECEIPT_STORAGE_DIR = directory;
  t.after(async () => {
    if (oldDirectory === undefined) delete process.env.RECEIPT_STORAGE_DIR;
    else process.env.RECEIPT_STORAGE_DIR = oldDirectory;
    for (const name of await readdir(directory)) await unlink(join(directory, name));
    await rmdir(directory);
  });
  const api = await startApi(t, db);
  const username = `cola-${randomUUID()}`;
  const password = randomBytes(24).toString("base64url");
  await db.admin.create({ data: { username, active: true, passwordHash: await hashAdminPassword(password) } });
  const login = await api("/admin/login", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(login.status, 200);
  const headers = { Cookie: login.headers.get("Set-Cookie").split(";")[0] };

  const university = await db.university.upsert({
    where: { slug: "udi" }, update: {}, create: { slug: "udi", name: "UDI" },
  });
  const category = await db.category.create({ data: { slug: randomUUID(), name: "Categoría ficticia" } });
  const product = await db.product.create({
    data: { name: "Nombre actual", categoryId: category.id, priceMinor: 1600, active: true, available: true },
  });
  const token = randomBytes(32).toString("base64url");
  const requestedFor = new Date(Date.now() + 86_400_000);
  const baseTime = Date.now();
  async function createOrder(orderStatus, index, trackingToken = randomBytes(32).toString("base64url")) {
    return db.order.create({ data: {
      publicId: `PM-${randomUUID()}`,
      trackingTokenHash: createHash("sha256").update(trackingToken).digest("hex"),
      universityId: university.id,
      customerName: "Cliente ficticio", customerPhone: "70000000",
      deliveryReference: "Entrada de prueba", notes: "Sin picante", requestedFor,
      createdAt: new Date(baseTime + index), orderStatus, foodTotalMinor: 2800,
      items: { create: {
        productId: product.id, productNameSnapshot: "Nombre original",
        quantity: 2, unitPriceMinor: 1400, lineTotalMinor: 2800,
      } },
      payment: { create: {} },
    } });
  }
  const pending = await createOrder("pending", 0);
  const submitted = await createOrder("pending", 1, token);
  const cancelled = await createOrder("cancelled", 2);
  const delivered = await createOrder("delivered", 3);

  const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: "blue" } }).png().toBuffer();
  const body = new FormData();
  body.append("receipt", new Blob([bytes], { type: "image/png" }), "demo.png");
  const upload = await api(`/orders/track/${token}/receipt`, { method: "POST", body });
  assert.equal(upload.status, 201);
  const receipt = await db.receipt.findFirstOrThrow({ where: { paymentOrderId: submitted.id } });

  async function list(query = "") {
    const response = await api(`/admin/orders${query}`, { headers });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    const json = await response.text();
    assert.ok(!json.includes(receipt.storageKey));
    return JSON.parse(json);
  }

  const first = await list("?limit=1");
  assert.deepEqual(first, {
    orders: [{
      id: submitted.id, publicId: submitted.publicId,
      customer: { name: "Cliente ficticio", phone: "70000000" }, universityId: "udi",
      deliveryReference: "Entrada de prueba", notes: "Sin picante", requestedFor: requestedFor.toISOString(),
      orderStatus: "pending", paymentStatus: "under_review", foodTotalMinor: 2800,
      items: [{ productId: product.id, name: "Nombre original", quantity: 2, unitPriceMinor: 1400, lineTotalMinor: 2800 }],
      receipts: [{ receiptId: receipt.id, contentType: "image/png", sizeBytes: bytes.length }],
    }],
    nextOffset: 1,
  });
  const second = await list("?limit=1&offset=1");
  assert.deepEqual(second.orders.map(({ id, paymentStatus }) => [id, paymentStatus]), [[pending.id, "pending"]]);
  assert.equal(second.nextOffset, null);
  assert.deepEqual((await list("?view=history")).orders.map(({ id }) => id),
    [delivered.id, cancelled.id, submitted.id, pending.id]);
  assert.deepEqual((await list("?view=history&orderStatus=cancelled&paymentStatus=pending")).orders.map(({ id }) => id),
    [cancelled.id]);
  assert.deepEqual((await list("?orderStatus=cancelled")).orders, []);
  assert.deepEqual((await list("?orderStatus=pending&paymentStatus=under_review")).orders.map(({ id }) => id),
    [submitted.id]);
  assert.deepEqual(await list("?offset=9007199254740991"), { orders: [], nextOffset: null });

  const path = (orderId) => `/admin/orders/${orderId}/receipts/${receipt.id}`;
  const file = await api(path(submitted.id), { headers });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("Content-Type"), "image/png");
  assert.equal(file.headers.get("Cache-Control"), "no-store");
  assert.equal(file.headers.get("X-Content-Type-Options"), "nosniff");
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), bytes);
  for (const privatePath of ["/admin/orders", path(submitted.id)]) {
    assert.equal((await api(privatePath)).status, 401);
  }
  const wrongOrder = await api(path(pending.id), { headers });
  assert.equal(wrongOrder.status, 404);
  const missing = await wrongOrder.json();
  assert.equal((await api(`/receipts/${receipt.storageKey}`)).status, 404);
  await unlink(join(directory, receipt.storageKey));
  const missingFile = await api(path(submitted.id), { headers });
  assert.equal(missingFile.status, 404);
  assert.deepEqual(await missingFile.json(), missing);
});
