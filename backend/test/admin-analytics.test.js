import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";

const origin = "http://localhost:5173";
const analytics = "/admin/analytics";
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const token = randomBytes(32).toString("base64url");
const Cookie = `pachamole_admin_session=${token}`;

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

test("la analítica exige una sesión y valida los parámetros antes de agregar ventas", async (t) => {
  const api = await start(t, {
    adminSession: { findUnique: async ({ where }) => where.tokenHash === sha256(token) ? {
      adminId: uuid(1), expiresAt: new Date(Date.now() + 60_000), lastActivityAt: new Date(),
    } : null },
  });
  for (const headers of [{}, { Cookie: `pachamole_admin_session=${randomBytes(32).toString("base64url")}` }]) {
    const body = await readJson(await api(`${analytics}?limit=0`, { headers }), 401);
    assert.equal(body.error.code, "ADMIN_SESSION_REQUIRED");
  }
  for (const [field, query] of [
    ["groupBy", "groupBy=category"],
    ["groupBy", "groupBy=product&groupBy=university"],
    ["limit", "limit=0"],
    ["limit", "limit=101"],
    ["offset", "offset=-1"],
    ["offset", "offset=9007199254740992"],
    ["offset", "offset=0&offset=0"],
  ]) {
    const body = await readJson(await api(`${analytics}?${query}`, { headers: { Cookie } }), 422);
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.deepEqual(body.error.details.map((detail) => detail.field), [field]);
  }
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_ANALYTICS_TEST_DATABASE_URL;
test("agrupa y pagina ventas verificadas con Express y PostgreSQL", {
  skip: !databaseUrl && "Define PACHAMOLE_ADMIN_ANALYTICS_TEST_DATABASE_URL con una base local vacía y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, "test");
  assert.match(databaseName ?? "", /^pachamole_test_admin_analytics(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, databaseName);
  assert.equal(await db.university.count(), 0, "Usa una base de pruebas vacía");

  const now = new Date();
  const admin = await db.admin.create({ data: { active: true } });
  await db.adminSession.create({ data: {
    adminId: admin.id, tokenHash: sha256(token), lastActivityAt: now, expiresAt: new Date(+now + 60_000),
  } });
  const api = await start(t, db);
  const report = async (query = "") => readJson(await api(`${analytics}${query}`, { headers: { Cookie } }), 200);
  const empty = { rows: [], nextOffset: null };
  assert.deepEqual(await report(), empty);
  assert.deepEqual(await report("?groupBy=product"), empty);

  await db.university.createMany({ data: [
    { id: uuid(1), slug: "udi", name: "UDI" },
    { id: uuid(2), slug: "univalle", name: "Univalle" },
    { id: uuid(3), slug: "ucebol", name: "UCEBOL" },
  ] });
  const category = await db.category.create({ data: { slug: "analitica", name: "Analítica" } });
  await db.product.createMany({ data: [
    { id: uuid(11), name: "Producto inactivo", categoryId: category.id, priceMinor: 9000, active: false, available: false },
    { id: uuid(12), name: "Producto activo", categoryId: category.id, priceMinor: 7000, active: true, available: true },
    { id: uuid(13), name: "Producto sin venta", categoryId: category.id, priceMinor: 8000, active: true, available: true },
  ] });
  async function createOrder(id, university, paymentStatus, lines) {
    const items = lines.map(([product, quantity, unitPriceMinor]) => ({
      productId: uuid(product), productNameSnapshot: "Nombre histórico", quantity, unitPriceMinor,
      lineTotalMinor: quantity * unitPriceMinor,
    }));
    const foodTotalMinor = items.reduce((total, item) => total + item.lineTotalMinor, 0);
    const credit = ["verified", "refund_pending"].includes(paymentStatus)
      ? { creditedAmountMinor: foodTotalMinor, verifiedAt: now, verifiedBy: admin.id, bankReference: `referencia-${id}` }
      : {};
    await db.order.create({ data: {
      id: uuid(id), publicId: `PM-ANALITICA-${id}`, universityId: uuid(university),
      trackingTokenHash: sha256(`token-${id}`), customerName: "Persona ficticia", customerPhone: "70000000",
      deliveryReference: "Puerta de prueba", requestedFor: now, foodTotalMinor,
      orderStatus: paymentStatus === "refund_pending" ? "cancelled" : "pending",
      items: { create: items },
      ...(paymentStatus && { payment: { create: { paymentStatus, ...credit } } }),
    } });
  }

  await createOrder(21, 1, "verified", [[11, 2, 1400], [12, 1, 500]]);
  await createOrder(22, 1, "verified", [[11, 1, 1600]]);
  await createOrder(23, 2, "verified", [[12, 3, 500]]);
  await createOrder(24, 1, "under_review", [[11, 5, 1400]]);
  await createOrder(25, 3, "refund_pending", [[13, 2, 8000]]);
  await createOrder(26, 1, "issue", [[11, 1, 1500]]);
  await createOrder(27, 1, "pending", [[11, 1, 1500]]);
  await createOrder(28, 3, null, [[13, 1, 8000]]);

  const universityRows = [
    { universityId: "udi", orderCount: 2, foodTotalMinor: 4900 },
    { universityId: "univalle", orderCount: 1, foodTotalMinor: 1500 },
  ];
  const productRows = [
    { productId: uuid(11), quantity: 3, foodTotalMinor: 4400 },
    { productId: uuid(12), quantity: 4, foodTotalMinor: 2000 },
  ];
  assert.deepEqual(await report(), { rows: universityRows, nextOffset: null });
  for (const [groupBy, rows] of [["university", universityRows], ["product", productRows]]) {
    assert.deepEqual(await report(`?groupBy=${groupBy}&limit=1`), { rows: [rows[0]], nextOffset: 1 });
    assert.deepEqual(await report(`?groupBy=${groupBy}&limit=1&offset=1`), { rows: [rows[1]], nextOffset: null });
    assert.deepEqual(await report(`?groupBy=${groupBy}&offset=9007199254740991`), empty);
  }

  const verified = await api(`/admin/orders/${uuid(24)}/payment`, {
    method: "PATCH",
    headers: { Cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ paymentStatus: "verified", creditedAmountMinor: 7000 }),
  });
  assert.equal((await readJson(verified, 200)).paymentStatus, "verified");
  assert.deepEqual(await report("?limit=1"), {
    rows: [{ universityId: "udi", orderCount: 3, foodTotalMinor: 11900 }], nextOffset: 1,
  });
  assert.deepEqual(await report("?groupBy=product&limit=1"), {
    rows: [{ productId: uuid(11), quantity: 8, foodTotalMinor: 11400 }], nextOffset: 1,
  });
});
