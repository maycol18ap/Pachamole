import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import app, { createApp } from "../src/app.js";

async function withOrders(application, check) {
  const server = application.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/orders`;
  try {
    await check((body, key) => fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    }), (token) => fetch(`${url}/track/${token}`, { signal: AbortSignal.timeout(5000) }));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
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
    ]) {
      const response = await post(body, key);
      assert.equal(response.status, 422);
      assert.equal((await response.json()).error.details[0].field, field);
    }
  });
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
test("el registro guarda el precio real y un solo pedido ante reintentos concurrentes", {
  skip: !databaseUrl && "Define PACHAMOLE_ORDERS_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const url = new URL(databaseUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
      /^\/pachamole_test(_[a-z0-9]+)*$/.test(url.pathname) &&
      url.searchParams.size === 1 && url.searchParams.get("schema") === "pachamole",
    "Usa una base local descartable pachamole_test con el esquema pachamole",
  );
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await db.university.upsert({ where: { slug: "udi" }, create: { slug: "udi", name: "UDI" }, update: {} });
  const category = await db.category.create({ data: { slug: randomUUID(), name: "Categoría de prueba" } });
  const product = await db.product.create({
    data: { categoryId: category.id, name: "Producto de prueba", priceMinor: 1400, active: true, available: true },
  });
  const key = randomUUID();
  const body = {
    ...makeOrder(product.id),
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
    const closed = await post({ ...body, requestedFor: body.requestedFor.replace("12:00", "22:00") }, randomUUID());
    assert.equal(closed.status, 422);
    await closed.json();
    assert.equal(await db.order.count({ where: { items: { some: { productId: product.id } } } }), 1);
  });
});
