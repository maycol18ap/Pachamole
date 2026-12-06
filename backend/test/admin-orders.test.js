import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";

const origin = "http://localhost:5173";
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const receiptPath = (id, receiptId) => `/admin/orders/${id}/receipts/${receiptId}`;
const sessionRequired = { error: { code: "ADMIN_SESSION_REQUIRED", message: "Se requiere una sesión administrativa válida." } };
const receiptMissing = { error: { code: "NOT_FOUND", message: "Comprobante no encontrado." } };

async function start(t, db) {
  const server = createApp(undefined, db, { origin }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, options);
}

async function readJson(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  return response.json();
}

test("las rutas de producción rechazan solicitudes sin sesión antes de consultar pedidos o adjuntos", async (t) => {
  const api = await start(t, {});
  for (const path of ["/admin/orders?limit=0", receiptPath(uuid(1), uuid(2)), receiptPath("%E0%A4%A", uuid(2))]) {
    assert.deepEqual(await readJson(await api(path), 401), sessionRequired);
    assert.deepEqual(await readJson(await api(path, {
      headers: { Cookie: "pachamole_admin_session=invalida" },
    }), 401), sessionRequired);
  }
});

test("la cola rechaza estados, vistas y paginación inválidos o repetidos con 422", async (t) => {
  const date = new Date();
  const api = await start(t, {
    adminSession: { findUnique: async () => ({ adminId: uuid(1), expiresAt: new Date(+date + 60_000), lastActivityAt: date }) },
  });
  const Cookie = `pachamole_admin_session=${randomBytes(32).toString("base64url")}`;
  for (const [field, query] of [
    ["view", "view=all"], ["view", "view=active&view=history"],
    ["orderStatus", "orderStatus="], ["orderStatus", "orderStatus=pending&orderStatus=pending"],
    ["paymentStatus", "paymentStatus=delivered"], ["paymentStatus", "paymentStatus=issue&paymentStatus=issue"],
    ["limit", "limit=0"], ["limit", "limit=101"], ["limit", "limit=2&limit=2"],
    ["offset", "offset=-1"], ["offset", "offset=1.2"], ["offset", "offset=9007199254740992"], ["offset", "offset=0&offset=0"],
  ]) {
    const response = await api(`/admin/orders?${query}`, { headers: { Cookie } });
    const body = await readJson(response, 422);
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.deepEqual(body.error.details.map((detail) => detail.field), [field]);
  }
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_ORDERS_TEST_DATABASE_URL;
test("cola y archivos privados con Express y PostgreSQL", {
  skip: !databaseUrl && "Define PACHAMOLE_ADMIN_ORDERS_TEST_DATABASE_URL con una base local vacía y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, "test");
  assert.match(databaseName ?? "", /^pachamole_test_admin_orders(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, databaseName);
  assert.equal(await db.order.count(), 0, "Usa una base de pruebas vacía");

  const directory = await mkdtemp(join(tmpdir(), "pachamole-admin-orders-"));
  const originalDirectory = process.env.RECEIPT_STORAGE_DIR;
  process.env.RECEIPT_STORAGE_DIR = directory;
  t.after(async () => {
    if (originalDirectory === undefined) delete process.env.RECEIPT_STORAGE_DIR;
    else process.env.RECEIPT_STORAGE_DIR = originalDirectory;
    await rm(directory, { recursive: true });
  });
  const api = await start(t, db);
  const username = "cola-demo";
  const password = randomBytes(24).toString("base64url");
  const admin = await db.admin.create({
    data: { username, passwordHash: await hashAdminPassword(password), active: true },
  });
  const university = await db.university.create({ data: { slug: "udi", name: "UDI" } });
  const product = await db.product.create({
    data: {
      category: { create: { slug: "pruebas", name: "Pruebas" } },
      name: "Nombre vigente", priceMinor: 1600, active: true, available: true,
    },
  });
  const token = randomBytes(32).toString("base64url");
  const day = (n) => new Date(Date.UTC(2026, 11, n, 16));
  const requestedFor = day(20);
  const fixtures = [
    [1, "PM-ACTIVO-ADJUNTO", "pending", "pending", 5, 20],
    [2, "PM-ACTIVO-EMPATE", "pending", "pending", 5, 20],
    [3, "PM-ACTIVO-INCIDENCIA", "scheduled", "issue", 4, 20],
    [4, "PM-ACTIVO-PRIMERO", "pending", "pending", 10, 19],
    [5, "PM-REEMBOLSO", "cancelled", "refund_pending", 3, 20],
    [6, "PM-INCIDENCIA-HISTORIAL-A", "delivered", "issue", 2, 20],
    [7, "PM-INCIDENCIA-HISTORIAL-B", "cancelled", "issue", 2, 20],
    [8, "PM-VERIFICADO", "delivered", "verified", 12, 20],
    [9, "PM-SIN-PAGO", "cancelled", null, 11, 20],
  ];
  for (const [id, publicId, orderStatus, paymentStatus, registered, requested] of fixtures) {
    const verified = ["verified", "refund_pending"].includes(paymentStatus)
      ? { verifiedBy: admin.id, creditedAmountMinor: 2800, verifiedAt: day(15), bankReference: `privado-${id}` }
      : {};
    await db.order.create({
      data: {
        id: uuid(id), publicId, orderStatus, requestedFor: day(requested), createdAt: day(registered),
        trackingTokenHash: id === 1 ? sha256(token) : sha256(randomUUID()),
        universityId: university.id, customerName: "Persona ficticia", customerPhone: "70000000",
        deliveryReference: "Puerta de prueba", notes: "Sin picante", foodTotalMinor: 2800,
        items: { create: { productId: product.id, productNameSnapshot: "Nombre histórico", quantity: 2,
          unitPriceMinor: 1400, lineTotalMinor: 2800 } },
        ...(paymentStatus && { payment: { create: { paymentStatus, ...verified } } }),
      },
    });
  }

  const bytesByType = new Map();
  for (const format of ["png", "jpeg", "png"]) {
    const bytes = await sharp({ create: { width: 3, height: 2, channels: 3, background: "#C08040" } })
      .toFormat(format).toBuffer();
    const type = `image/${format}`;
    bytesByType.set(type, bytes);
    const body = new FormData();
    body.append("receipt", new Blob([bytes], { type }), `prueba.${format}`);
    assert.deepEqual(await readJson(await api(`/orders/track/${token}/receipt`, { method: "POST", body }), 201), {
      publicId: "PM-ACTIVO-ADJUNTO", orderStatus: "pending", paymentStatus: "under_review",
    });
  }
  const uploaded = await db.receipt.findMany({ where: { paymentOrderId: uuid(1) }, orderBy: { id: "asc" } });
  const [older, ...newer] = uploaded;
  await db.receipt.updateMany({ where: { id: { in: newer.map((receipt) => receipt.id) } }, data: { uploadedAt: day(16) } });
  await db.receipt.update({ where: { id: older.id }, data: { uploadedAt: day(15) } });

  const loggedIn = await api("/admin/login", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const Cookie = loggedIn.headers.get("Set-Cookie")?.split(";")[0];
  assert.deepEqual(await readJson(loggedIn, 200), { authenticated: true });
  assert.ok(Cookie);
  const auth = (path) => api(path, { headers: { Cookie } });

  await t.test("ordena ambas vistas y cuenta todas las incidencias y reembolsos en cada página", async () => {
    for (const [query, ids, nextOffset] of [
      ["", [4, 3, 1, 2], null],
      ["?limit=2", [4, 3], 2],
      ["?limit=2&offset=2", [1, 2], null],
      ["?orderStatus=pending&paymentStatus=under_review", [1], null],
      ["?orderStatus=cancelled", [], null],
      ["?paymentStatus=refund_pending", [], null],
      ["?paymentStatus=issue", [3], null],
      ["?limit=1&offset=9007199254740991", [], null],
      ["?view=history&limit=2", [5, 6], 2],
      ["?view=history&limit=2&offset=2", [7, 8], 4],
      ["?view=history&limit=2&offset=4", [9], null],
      ["?view=history&limit=2&offset=6", [], null],
      ["?view=history&paymentStatus=issue", [6, 7], null],
      ["?view=history&orderStatus=cancelled&paymentStatus=refund_pending", [5], null],
    ]) {
      const result = await readJson(await auth(`/admin/orders${query}`), 200);
      assert.deepEqual(result.orders.map(({ id }) => id), ids.map(uuid), query);
      assert.equal(result.nextOffset, nextOffset, query);
      assert.equal(result.attentionCount, 4, query);
    }
    const result = await readJson(await auth("/admin/orders?paymentStatus=under_review"), 200);
    assert.deepEqual(result, {
      orders: [{
        id: uuid(1), publicId: "PM-ACTIVO-ADJUNTO",
        customer: { name: "Persona ficticia", phone: "70000000" },
        universityId: "udi", deliveryReference: "Puerta de prueba", notes: "Sin picante",
        requestedFor: requestedFor.toISOString(), orderStatus: "pending", paymentStatus: "under_review", foodTotalMinor: 2800,
        delivery: null,
        items: [{ productId: product.id, name: "Nombre histórico", quantity: 2, unitPriceMinor: 1400, lineTotalMinor: 2800 }],
        receipts: [...newer, older].map(({ id, contentType, sizeBytes }) => ({ receiptId: id, contentType, sizeBytes })),
      }],
      nextOffset: null, attentionCount: 4,
    });
    const refunds = await readJson(await auth("/admin/orders?view=history&paymentStatus=refund_pending"), 200);
    assert.deepEqual(Object.keys(refunds.orders[0]).sort(), Object.keys(result.orders[0]).sort());
  });

  await t.test("solo una sesión vigente abre JPEG y PNG del pedido correcto", async () => {
    const [receipt] = newer;
    for (const { id, contentType } of uploaded) {
      const response = await auth(receiptPath(uuid(1), id));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("Content-Type"), contentType);
      assert.equal(response.headers.get("Content-Disposition"), "inline");
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytesByType.get(contentType));
    }
    const path = receiptPath(uuid(1), receipt.id);
    assert.deepEqual(await readJson(await api(path), 401), sessionRequired);
    const tracking = await readJson(await api(`/orders/track/${token}`), 200);
    assert.deepEqual(tracking, {
      publicId: "PM-ACTIVO-ADJUNTO", orderStatus: "pending", paymentStatus: "under_review", foodTotalMinor: 2800,
    });
    assert.equal((await api(`/receipts/${receipt.storageKey}`)).status, 404);
    assert.equal((await api(`/orders/track/${token}/receipt/${receipt.id}`)).status, 404);
    for (const missing of [
      receiptPath(uuid(99), receipt.id), receiptPath(uuid(2), receipt.id),
      receiptPath(uuid(1), uuid(99)), receiptPath("%E0%A4%A", receipt.id), receiptPath(uuid(1), "invalid"),
    ]) {
      assert.deepEqual(await readJson(await auth(missing), 404), receiptMissing);
    }

    const tokenHash = sha256(Cookie.split("=")[1]);
    const original = await db.adminSession.findUniqueOrThrow({ where: { tokenHash } });
    const expired = new Date(Date.now() - 1000);
    await db.adminSession.update({
      where: { tokenHash }, data: { expiresAt: expired, lastActivityAt: new Date(+expired - 1000) },
    });
    assert.deepEqual(await readJson(await auth(path), 401), sessionRequired);
    await db.adminSession.update({
      where: { tokenHash }, data: { expiresAt: original.expiresAt, lastActivityAt: original.lastActivityAt },
    });
    await db.admin.update({ where: { id: admin.id }, data: { active: false } });
    assert.deepEqual(await readJson(await auth(path), 401), sessionRequired);
    await db.admin.update({ where: { id: admin.id }, data: { active: true } });

    await unlink(join(directory, receipt.storageKey));
    assert.deepEqual(await readJson(await auth(path), 404), receiptMissing);
    const logout = await api("/admin/logout", { method: "POST", headers: { Cookie, Origin: origin } });
    assert.equal(logout.status, 204);
    assert.deepEqual(await readJson(await auth("/admin/orders"), 401), sessionRequired);
    assert.deepEqual(await readJson(await auth(receiptPath(uuid(1), older.id)), 401), sessionRequired);
  });
});
