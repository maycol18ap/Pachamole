import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import express from "express";
import app, { createApp } from "../src/app.js";
import { handleApiError, ValidationError } from "../src/middleware/api-errors.js";
import { changeOrderStatus } from "../src/modules/admin/admin-order-changes.js";
import { createOrderSchedule } from "../src/modules/orders/order-schedule.js";
import { createOrdersRouter } from "../src/modules/orders/orders.routes.js";

async function withOrders(application, check) {
  const server = application.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api`;
  const request = (path, options) => fetch(`${url}${path}`, { signal: AbortSignal.timeout(5000), ...options });
  try {
    await check((body, key) => request("/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
      body: JSON.stringify(body),
    }), (token) => request(`/orders/track/${token}`), (query = "") => request(`/slots${query}`));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function scheduledApp(db, now, env = {}) {
  return express().use("/api", express.json(), createOrdersRouter(db, now, createOrderSchedule(env)), handleApiError);
}

function makeOrder(productId = randomUUID()) {
  return {
    customer: { name: "Cliente ficticio", phone: "70000000" },
    universityId: "udi",
    deliveryReference: "Entrada de prueba",
    requestedFor: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) + "T12:00:00-04:00",
    items: [{ productId, quantity: 2 }],
  };
}

test("el registro exige clave UUID v4 y UUID de producto sin consultar la base", async () => {
  const db = { $transaction: () => assert.fail("No debe consultar la base") };
  await withOrders(createApp(undefined, db), async (post) => {
    for (const [body, key, field] of [
      [makeOrder(), undefined, "Idempotency-Key"],
      [makeOrder(), "clave-corta", "Idempotency-Key"],
      [makeOrder("producto_1"), randomUUID(), "items[0].productId"],
      [{ ...makeOrder(), requestedFor: "2030-01-02T11:00:00" }, randomUUID(), "requestedFor"],
    ]) {
      const response = await post(body, key);
      assert.equal(response.status, 422);
      assert.equal((await response.json()).error.details[0].field, field);
    }
  });
});

test("la consulta de franjas exige una única fecha válida y distingue una fecha sin franjas", async () => {
  await withOrders(createApp(undefined, {}), async (_post, _track, slots) => {
    for (const query of ["", "?date=", "?date=2026-02-29", "?date=2026-12-4", "?date=2030-01-02&date=2030-01-03"]) {
      const response = await slots(query);
      assert.equal(response.status, 422, query);
      const { error } = await response.json();
      assert.equal(error.code, "VALIDATION_ERROR");
      assert.equal(error.details[0].field, "date");
    }
    const response = await slots("?date=2024-02-29");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), { date: "2024-02-29", timeZone: "America/La_Paz", slots: [] });
  });
});

test("la apertura, el cierre y la anticipación usan la hora boliviana con otra zona de proceso", async (t) => {
  const originalZone = process.env.TZ;
  process.env.TZ = "Pacific/Kiritimati";
  t.after(() => {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
  });
  assert.equal(new Date("2026-12-04T14:30:00Z").getDate(), 5);
  const schedule = createOrderSchedule({});
  let now = Date.parse("2026-12-04T14:30:00Z");
  const opens = "2026-12-04T11:00:00-04:00";
  const db = {
    order: { findMany: async () => [] },
    $transaction: (run) => run({ orderIdempotency: { findUnique: async () => null } }),
  };
  assert.equal(schedule.requireSlot(new Date(opens), now).start, Date.parse(opens));
  assert.equal(schedule.requireSlot(new Date("2026-12-04T22:30:00Z"), now).end, Date.parse("2026-12-04T19:00:00-04:00"));
  for (const time of ["10:30:00", "11:12:00", "11:30:00.001", "19:00:00", "19:30:00"]) {
    assert.throws(() => schedule.requireSlot(new Date(`2026-12-04T${time}-04:00`), now), ValidationError);
  }

  await withOrders(scheduledApp(db, () => now, { ORDER_CLOSE_TIME: "22:00" }), async (post, _track, slots) => {
    const response = await slots("?date=2026-12-04");
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.timeZone, "America/La_Paz");
    assert.equal(data.slots.length, 16);
    assert.deepEqual(data.slots[0], { requestedFor: opens });
    assert.deepEqual(data.slots.at(-1), { requestedFor: "2026-12-04T18:30:00-04:00" });

    for (const time of ["19:00", "19:30"]) {
      const requestedFor = `2026-12-04T${time}:00-04:00`;
      const rejected = await post({ ...makeOrder(), requestedFor }, randomUUID());
      assert.equal(rejected.status, 422);
      assert.equal((await rejected.json()).error.details[0].field, "requestedFor");
    }

    now += 1;
    assert.throws(() => schedule.requireSlot(new Date(opens), now), ValidationError);
    const later = await slots("?date=2026-12-04");
    assert.equal((await later.json()).slots[0].requestedFor, "2026-12-04T11:30:00-04:00");
  });
});

test("la configuración permite un horario distinto y valida sus límites", async () => {
  const schedule = createOrderSchedule({
    ORDER_OPEN_TIME: "11:15", ORDER_CLOSE_TIME: "12:00", ORDER_SLOT_INTERVAL_MINUTES: "20",
    ORDER_MIN_NOTICE_MINUTES: "0", ORDER_SLOT_CAPACITY: "2",
  });
  const date = "2026-12-04";
  const now = Date.parse(`${date}T11:15:00-04:00`);
  assert.throws(() => schedule.requireSlot(new Date(now), now), ValidationError);
  assert.equal(schedule.capacity, 2);
  assert.deepEqual(await schedule.availableSlots({ order: { findMany: async () => [] } }, date, now), [
    { requestedFor: `${date}T11:35:00-04:00` }, { requestedFor: `${date}T11:55:00-04:00` },
  ]);
  assert.deepEqual(schedule.requireSlot(new Date(`${date}T11:55:00-04:00`), now), {
    start: Date.parse(`${date}T11:55:00-04:00`), end: Date.parse(`${date}T12:00:00-04:00`),
  });
  assert.throws(() => createOrderSchedule({ ORDER_OPEN_TIME: "9:00" }), /ORDER_OPEN_TIME/);
  assert.throws(() => createOrderSchedule({ ORDER_CLOSE_TIME: "11:00" }), /ORDER_CLOSE_TIME/);
  assert.throws(() => createOrderSchedule({ ORDER_SLOT_INTERVAL_MINUTES: "0" }), /ORDER_SLOT_INTERVAL_MINUTES/);
  assert.throws(() => createOrderSchedule({ ORDER_MIN_NOTICE_MINUTES: "1.5" }), /ORDER_MIN_NOTICE_MINUTES/);
  assert.throws(() => createOrderSchedule({ ORDER_SLOT_CAPACITY: "0" }), /ORDER_SLOT_CAPACITY/);
});

test("el registro limita solicitudes por IP antes de entrar a la transacción", async () => {
  await withOrders(createApp(undefined, {}), async (post) => {
    for (let i = 0; i < 30; i++) {
      const response = await post({});
      assert.equal(response.status, 422);
      await response.json();
    }
    const limited = await post({});
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("Retry-After")) > 0);
    assert.equal((await limited.json()).error.code, "RATE_LIMITED");
  });
});

test("el seguimiento responde igual al ID público, al token inválido y al desconocido", async () => {
  const lookups = [];
  const db = { order: { findUnique: async ({ where }) => {
    lookups.push(where);
    return null;
  } } };
  const missing = randomBytes(32).toString("base64url");
  await withOrders(createApp(undefined, db), async (_post, track) => {
    for (const invalid of ["PM-DEMO-001", "token-corto", "%E0%A4%A", missing]) {
      const response = await track(invalid);
      assert.equal(response.status, 404);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.deepEqual(await response.json(), {
        error: { code: "NOT_FOUND", message: "Pedido no encontrado." },
      });
    }
  });
  assert.deepEqual(lookups, [{
    trackingTokenHash: createHash("sha256").update(missing).digest("hex"),
  }]);
});

test("el seguimiento limita consultas por IP y evita guardar el resultado en caché", async () => {
  await withOrders(createApp(undefined, {}), async (_post, track) => {
    for (let i = 0; i < 120; i++) {
      const response = await track("token-corto");
      assert.equal(response.status, 404);
      await response.json();
    }
    const limited = await track("token-corto");
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("Cache-Control"), "no-store");
    assert.ok(Number(limited.headers.get("Retry-After")) > 0);
    assert.equal((await limited.json()).error.code, "RATE_LIMITED");
  });
});

const databaseUrl = process.env.PACHAMOLE_ORDERS_TEST_DATABASE_URL;
const databaseTest = {
  skip: !databaseUrl && "Define PACHAMOLE_ORDERS_TEST_DATABASE_URL con una base local descartable y migrada",
};

async function orderFixture(t) {
  const url = new URL(databaseUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
      /^\/pachamole_test(_[a-z0-9]+)*$/.test(url.pathname) &&
      url.searchParams.size === 1 && url.searchParams.get("schema") === "pachamole",
    "Usa una base local descartable pachamole_test con el esquema pachamole",
  );
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  const university = await db.university.upsert({ where: { slug: "udi" }, create: { slug: "udi", name: "UDI" }, update: {} });
  const category = await db.category.create({ data: { slug: randomUUID(), name: "Categoría de prueba" } });
  const product = await db.product.create({
    data: { categoryId: category.id, name: "Producto de prueba", priceMinor: 1400, active: true, available: true },
  });
  const { _max } = await db.order.aggregate({ _max: { requestedFor: true } });
  const date = new Date(Math.max(Date.now(), _max.requestedFor?.getTime() ?? 0) + 2 * 86_400_000).toISOString().slice(0, 10);
  return { db, university, product, date };
}

test("el registro guarda el precio real y un solo pedido ante reintentos concurrentes", databaseTest, async (t) => {
  const { db, product, date } = await orderFixture(t);
  const key = randomUUID();
  const body = {
    ...makeOrder(product.id),
    requestedFor: `${date}T12:00:00-04:00`,
    foodTotalMinor: 2,
    orderStatus: "delivered",
    items: [{ productId: product.id, quantity: 1, unitPriceMinor: 1 }, { productId: product.id, quantity: 1 }],
  };

  await withOrders(createApp(undefined, db), async (post, track) => {
    const first = await Promise.all([post(body, key), post(body, key)]);
    for (const response of first) {
      assert.equal(response.status, 201);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
    }
    const [created, duplicate] = await Promise.all(first.map((response) => response.json()));
    assert.deepEqual(created, duplicate);
    assert.deepEqual(Object.keys(created).sort(), ["foodTotalMinor", "orderStatus", "paymentStatus", "publicId", "trackingToken"]);
    assert.equal(created.foodTotalMinor, 2800);
    assert.equal(created.orderStatus, "pending");
    assert.equal(created.paymentStatus, "pending");
    assert.match(created.trackingToken, /^[A-Za-z0-9_-]{43}$/);
    const rows = await db.order.findMany({
      where: { items: { some: { productId: product.id } } },
      include: { items: true, payment: true, auditEvents: true, idempotency: true },
    });
    assert.equal(rows.length, 1);
    const [saved] = rows;
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].quantity, 2);
    assert.equal(saved.items[0].unitPriceMinor, 1400);
    assert.equal(saved.items[0].productNameSnapshot, product.name);
    assert.equal(saved.payment.paymentStatus, "pending");
    assert.equal(saved.auditEvents[0].eventType, "order_created");
    const hash = (value) => createHash("sha256").update(value).digest("hex");
    assert.equal(saved.idempotency.keyHash, hash(key));
    assert.equal(saved.trackingTokenHash, hash(created.trackingToken));

    // El seguimiento lee los estados vigentes y excluye los datos privados del pedido.
    await db.payment.update({ where: { orderId: saved.id }, data: { paymentStatus: "under_review" } });
    const tracked = await track(created.trackingToken);
    assert.equal(tracked.status, 200);
    assert.equal(tracked.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await tracked.json(), {
      publicId: created.publicId, orderStatus: "pending", paymentStatus: "under_review", foodTotalMinor: 2800,
    });

    const overflow = await post({ ...body, items: [{ productId: product.id, quantity: 2_147_483_647 }] }, randomUUID());
    assert.equal(overflow.status, 422);
    await overflow.json();
    await db.product.update({ where: { id: product.id }, data: { priceMinor: 5000, available: false } });
    const replay = await post({ ...body, items: [{ productId: product.id, quantity: 2 }] }, key);
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), created);

    const different = await post({ ...body, notes: "Otro intento" }, key);
    assert.equal(different.status, 409);
    await different.json();
    const unavailable = await post(body, randomUUID());
    assert.equal(unavailable.status, 409);
    await unavailable.json();
    const past = await post({ ...body, requestedFor: "2000-01-01T12:00:00-04:00" }, randomUUID());
    assert.equal(past.status, 422);
    await past.json();
    const closed = await post({ ...body, requestedFor: body.requestedFor.replace("12:00", "19:00") }, randomUUID());
    assert.equal(closed.status, 422);
    await closed.json();
    assert.equal(await db.order.count({ where: { items: { some: { productId: product.id } } } }), 1);
  });
});

test("PostgreSQL confirma un solo último cupo, conserva reintentos y libera cancelaciones", databaseTest, async (t) => {
  const { db, university, product, date } = await orderFixture(t);
  const requestedFor = `${date}T11:00:00-04:00`;
  const slotStart = Date.parse(requestedFor);
  const previousDate = new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const afterHours = `${previousDate}T23:00:00-04:00`;
  let now = Date.parse(afterHours);
  const body = { ...makeOrder(product.id), requestedFor };
  await db.order.create({ data: {
    universityId: university.id, publicId: randomUUID(), trackingTokenHash: randomUUID(),
    customerName: "Pedido anterior", customerPhone: "70000000", deliveryReference: "Entrada de prueba",
    requestedFor: new Date(`${date}T11:10:00-04:00`), foodTotalMinor: 1400,
  } });

  let readsOfLastSlot = 0;
  const bothRead = Promise.withResolvers();
  const concurrentDb = db.$extends({ query: { order: { async count({ args, query }) {
    const occupied = await query(args);
    // Coordina ambas lecturas antes de permitir que se inserte el primer pedido.
    if (args.where.requestedFor.gte.getTime() === slotStart && occupied === 1 && readsOfLastSlot < 2) {
      if (++readsOfLastSlot === 2) bothRead.resolve();
      await bothRead.promise;
    }
    return occupied;
  } } } });
  const readCounts = () => db.$transaction([
    db.order.count(), db.orderItem.count(), db.payment.count(), db.auditEvent.count(), db.orderIdempotency.count(),
  ]);
  const settings = { ORDER_CLOSE_TIME: "11:30", ORDER_SLOT_CAPACITY: "2" };

  await withOrders(scheduledApp(concurrentDb, () => now, settings), async (post, _track, slots) => {
    const query = `?date=${date}`;
    const before = await readCounts();
    for (const invalidSlot of [afterHours, `${date}T11:30:00-04:00`, `${date}T11:10:00-04:00`, "9999-12-31T23:59:59-23:59"]) {
      const response = await post({ ...body, requestedFor: invalidSlot }, randomUUID());
      assert.equal(response.status, 422);
      assert.equal((await response.json()).error.details[0].field, "requestedFor");
    }
    assert.deepEqual(await readCounts(), before);
    assert.deepEqual((await (await slots(query)).json()).slots, [{ requestedFor }]);

    const keys = [randomUUID(), randomUUID()];
    const results = await Promise.all(keys.map(async (key) => {
      const response = await post(body, key);
      return { key, status: response.status, data: await response.json() };
    }));
    assert.equal(readsOfLastSlot, 2);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
    const winner = results.find(({ status }) => status === 201);
    const loser = results.find(({ status }) => status === 409);
    assert.equal(winner.data.orderStatus, "pending");
    assert.equal(winner.data.paymentStatus, "pending");
    assert.deepEqual(loser.data.error, { code: "CONFLICT", message: "La franja elegida ya no tiene cupo." });
    const full = await slots(query);
    assert.equal(full.status, 200);
    assert.deepEqual((await full.json()).slots, []);
    const replayFull = await post(body, winner.key);
    assert.equal(replayFull.status, 201);
    assert.deepEqual(await replayFull.json(), winner.data);

    now = Date.parse(`${date}T23:00:00-04:00`);
    const replayAfterClosing = await post(body, winner.key);
    assert.equal(replayAfterClosing.status, 201);
    assert.deepEqual(await replayAfterClosing.json(), winner.data);
    const newAfterClosing = await post(body, randomUUID());
    assert.equal(newAfterClosing.status, 422);
    assert.equal((await newAfterClosing.json()).error.details[0].field, "requestedFor");
    const changed = await post({ ...body, notes: "Cuerpo distinto" }, winner.key);
    assert.equal(changed.status, 409);
    assert.match((await changed.json()).error.message, /idempotencia/);
    assert.deepEqual(await readCounts(), before.map((count) => count + 1));

    const saved = await db.order.findUniqueOrThrow({ where: { publicId: winner.data.publicId } });
    const admin = await db.admin.create({ data: { active: true } });
    await changeOrderStatus(db, saved.id, admin.id, { orderStatus: "cancelled", reason: "Cancelación de prueba" });
    assert.equal(await db.auditEvent.count({ where: { orderId: saved.id, eventType: "order_cancelled" } }), 1);
    now = Date.parse(`${date}T10:30:00-04:00`);
    assert.deepEqual((await (await slots(query)).json()).slots, [{ requestedFor }]);
    const replacement = await post(body, loser.key);
    assert.equal(replacement.status, 201);
    await replacement.json();
    assert.equal(await db.order.count({ where: { requestedFor: { gte: new Date(slotStart), lt: new Date(slotStart + 30 * 60_000) } } }), 3);
  });
});
