import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";
import { analyticsWindow } from "../src/modules/admin/admin-analytics-summary.js";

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
    const summary = await readJson(await api(`${analytics}/summary?period=today`, { headers }), 401);
    assert.equal(summary.error.code, "ADMIN_SESSION_REQUIRED");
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
  for (const query of ["period=", "period=1d", "period=today&period=7d"]) {
    const body = await readJson(await api(`${analytics}/summary?${query}`, { headers: { Cookie } }), 422);
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.deepEqual(body.error.details.map((detail) => detail.field), ["period"]);
  }
});

test("los períodos usan la medianoche boliviana y fechas calendario contiguas", () => {
  const beforeMidnight = new Date("2026-01-01T03:59:59.999Z");
  const midnight = new Date("2026-01-01T04:00:00.000Z");
  const today = analyticsWindow("today", beforeMidnight);
  assert.deepEqual(today.dates, ["2025-12-31"]);
  assert.equal(today.previousStartAt.toISOString(), "2025-12-30T04:00:00.000Z");
  assert.equal(today.startAt.toISOString(), "2025-12-31T04:00:00.000Z");
  assert.deepEqual(today.endAt, midnight);
  assert.deepEqual(analyticsWindow("today", midnight).dates, ["2026-01-01"]);

  const week = analyticsWindow("7d", midnight);
  assert.deepEqual(week.current, { startDate: "2025-12-26", endDate: "2026-01-01" });
  assert.deepEqual(week.previous, { startDate: "2025-12-19", endDate: "2025-12-25" });
  assert.equal(week.dates.length, 7);

  const month = analyticsWindow("30d", new Date("2028-03-01T05:00:00Z"));
  assert.deepEqual(month.current, { startDate: "2028-02-01", endDate: "2028-03-01" });
  assert.deepEqual(month.previous, { startDate: "2028-01-02", endDate: "2028-01-31" });
  assert.equal(month.dates.at(-2), "2028-02-29");
  assert.equal(month.dates.length, 30);
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_ANALYTICS_TEST_DATABASE_URL;
test("agrupa, pagina y resume ventas verificadas con Express y PostgreSQL", {
  skip: !databaseUrl && "Define PACHAMOLE_ADMIN_ANALYTICS_TEST_DATABASE_URL con una base local vacía y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, "test");
  assert.match(databaseName ?? "", /^pachamole_test_admin_analytics(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, databaseName);
  assert.equal(await db.university.count(), 0, "Usa una base de pruebas vacía");

  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1, 2) });
  const now = new Date();
  const admin = await db.admin.create({ data: { active: true } });
  await db.adminSession.create({ data: {
    adminId: admin.id, tokenHash: sha256(token), lastActivityAt: now, expiresAt: new Date(+now + 60_000),
  } });
  const api = await start(t, db);
  const report = async (query = "") => readJson(await api(`${analytics}${query}`, { headers: { Cookie } }), 200);
  const summary = async (query = "") => readJson(await api(`${analytics}/summary${query}`, { headers: { Cookie } }), 200);
  const empty = { rows: [], nextOffset: null };
  const zero = { foodTotalMinor: 0, orderCount: 0, quantity: 0, averageTicketMinor: 0 };
  assert.deepEqual(await report(), empty);
  assert.deepEqual(await report("?groupBy=product"), empty);
  const emptySummary = await summary();
  assert.equal(emptySummary.period, "7d");
  assert.deepEqual(emptySummary.current.totals, zero);
  assert.deepEqual(emptySummary.previous.totals, zero);
  assert.deepEqual(emptySummary.universities, []);
  assert.deepEqual(emptySummary.topProducts, []);
  assert.equal(emptySummary.daily.length, 7);
  assert.ok(emptySummary.daily.every(({ foodTotalMinor }) => foodTotalMinor === 0));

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
  async function createOrder(id, university, paymentStatus, lines, verifiedAt = now) {
    const items = lines.map(([product, quantity, unitPriceMinor]) => ({
      productId: uuid(product), productNameSnapshot: "Nombre histórico", quantity, unitPriceMinor,
      lineTotalMinor: quantity * unitPriceMinor,
    }));
    const foodTotalMinor = items.reduce((total, item) => total + item.lineTotalMinor, 0);
    const credit = ["verified", "refund_pending"].includes(paymentStatus)
      ? { creditedAmountMinor: foodTotalMinor, verifiedAt, verifiedBy: admin.id, bankReference: `referencia-${id}` }
      : {};
    await db.order.create({ data: {
      id: uuid(id), publicId: `PM-ANALITICA-${id}`, universityId: uuid(university),
      trackingTokenHash: sha256(`token-${id}`), customerName: "Persona ficticia", customerPhone: "70000000",
      deliveryReference: "Puerta de prueba", requestedFor: now, foodTotalMinor,
      createdAt: new Date("2025-11-20T15:00:00Z"),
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

  const todayStart = new Date("2025-12-31T04:00:00Z");
  const yesterdayStart = new Date("2025-12-30T04:00:00Z");
  await db.payment.update({ where: { orderId: uuid(21) }, data: { verifiedAt: todayStart } });
  await db.payment.update({ where: { orderId: uuid(22) }, data: { verifiedAt: new Date(+todayStart - 1) } });
  await createOrder(29, 3, "verified", [[13, 1, 9900]], new Date("2026-01-01T04:00:00Z"));
  await createOrder(30, 1, "verified", [[11, 1, 705]], yesterdayStart);
  await createOrder(31, 1, "verified", [[11, 1, 450]], new Date(+yesterdayStart - 1));
  await createOrder(32, 3, "under_review", [[13, 50, 100]]);
  await db.product.createMany({ data: [14, 15, 16, 17, 18].map((n) => ({
    id: uuid(n), name: `Producto ${n}`, categoryId: category.id, priceMinor: 100, active: true, available: true,
  })) });
  await createOrder(33, 3, "verified", [[13, 3, 100], [14, 3, 200], [15, 2, 700], [16, 2, 100], [17, 1, 900], [18, 1, 100]]);

  const ids = Array.from({ length: 1001 }, (_, index) => uuid(100 + index));
  await db.$transaction([
    db.order.createMany({ data: ids.map((id) => ({
      id, publicId: `PM-ANALITICA-${id}`, trackingTokenHash: sha256(id), universityId: uuid(1),
      customerName: "Persona ficticia", customerPhone: "70000000", deliveryReference: "Puerta de prueba",
      requestedFor: new Date("2026-01-04T17:00:00Z"), foodTotalMinor: 100,
    })) }),
    db.payment.createMany({ data: ids.map((orderId) => ({
      orderId, paymentStatus: "verified", verifiedAt: now, verifiedBy: admin.id, creditedAmountMinor: 100,
    })) }),
    db.orderItem.createMany({ data: ids.map((orderId) => ({
      orderId, productId: uuid(12), productNameSnapshot: "Nombre histórico", quantity: 1, unitPriceMinor: 100, lineTotalMinor: 100,
    })) }),
  ]);

  const today = await summary("?period=today");
  assert.equal(today.timeZone, "America/La_Paz");
  assert.deepEqual(today.current, {
    startDate: "2025-12-31", endDate: "2025-12-31",
    totals: { foodTotalMinor: 115400, orderCount: 1005, quantity: 1024, averageTicketMinor: 115 },
  });
  assert.deepEqual(today.previous, {
    startDate: "2025-12-30", endDate: "2025-12-30",
    totals: { foodTotalMinor: 2305, orderCount: 2, quantity: 2, averageTicketMinor: 1153 },
  });
  assert.deepEqual(today.daily, [{ date: "2025-12-31", foodTotalMinor: 115400 }]);
  assert.deepEqual(today.universities, [
    { universityId: "udi", name: "UDI", foodTotalMinor: 110400, orderCount: 1003, quantity: 1009 },
    { universityId: "ucebol", name: "UCEBOL", foodTotalMinor: 3500, orderCount: 1, quantity: 12 },
    { universityId: "univalle", name: "Univalle", foodTotalMinor: 1500, orderCount: 1, quantity: 3 },
  ]);
  assert.deepEqual(today.topProducts, [
    { productId: uuid(12), name: "Producto activo", quantity: 1005, foodTotalMinor: 102100 },
    { productId: uuid(11), name: "Producto inactivo", quantity: 7, foodTotalMinor: 9800 },
    { productId: uuid(13), name: "Producto sin venta", quantity: 3, foodTotalMinor: 300 },
    { productId: uuid(14), name: "Producto 14", quantity: 3, foodTotalMinor: 600 },
    { productId: uuid(15), name: "Producto 15", quantity: 2, foodTotalMinor: 1400 },
  ]);

  const firstPage = await report("?limit=1");
  assert.deepEqual(firstPage, { rows: [{ universityId: "udi", orderCount: 1006, foodTotalMinor: 113155 }], nextOffset: 1 });
  assert.notEqual(today.current.totals.foodTotalMinor, firstPage.rows[0].foodTotalMinor);

  const week = await summary("?period=7d");
  assert.deepEqual(week.previous.totals, zero);
  assert.equal(week.daily.length, 7);
  assert.deepEqual(week.daily.slice(-4), [
    { date: "2025-12-28", foodTotalMinor: 0 }, { date: "2025-12-29", foodTotalMinor: 450 },
    { date: "2025-12-30", foodTotalMinor: 2305 }, { date: "2025-12-31", foodTotalMinor: 115400 },
  ]);
  const month = await summary("?period=30d");
  assert.equal(month.daily.length, 30);
  assert.equal(month.current.totals.foodTotalMinor, 118155);
  assert.deepEqual(month.previous.totals, zero);
});
