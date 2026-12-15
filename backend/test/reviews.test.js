import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp, JSON_BODY_LIMIT } from "../src/app.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";

const origin = "http://localhost:5173";
const adminPath = "/api/admin/reviews";
const publicPath = "/api/reviews";
const validReview = { rating: 5, comment: "  Llegó caliente y a tiempo.  " };
const tracking = (token) => `/api/orders/track/${token}`;

async function startApi(t, db) {
  const server = createApp(undefined, db, { origin }, null).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, options) => fetch(base + path, options);
}

function write(api, path, body, { method = "POST", cookie, requestOrigin = origin } = {}) {
  return api(path, {
    method,
    headers: { "Content-Type": "application/json", Origin: requestOrigin, ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
}

test("consulta token y entrega antes de leer el cuerpo y protege la moderación", async (t) => {
  const token = randomBytes(32).toString("base64url");
  const orderId = randomUUID();
  const hash = createHash("sha256").update(token).digest("hex");
  const api = await startApi(t, {
    order: { findUnique: async ({ where }) => where.trackingTokenHash === hash ? { id: orderId, orderStatus: "ready" } : null },
  });
  const path = tracking(token) + "/review";
  const unavailable = await write(api, path, {});
  assert.equal(unavailable.status, 409);
  assert.equal(unavailable.headers.get("Cache-Control"), "no-store");
  const unknown = await write(api, tracking("PM-EJEMPLO") + "/review", {});
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).error.code, "NOT_FOUND");
  const unknownMalformed = await api(tracking(randomBytes(32).toString("base64url")) + "/review", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
  });
  assert.equal(unknownMalformed.status, 404);
  assert.equal(unknownMalformed.headers.get("Cache-Control"), "no-store");
  assert.equal((await api(adminPath)).status, 401);
  assert.equal((await write(api, `${adminPath}/${orderId}`, { status: "published" }, { method: "PATCH" })).status, 401);
});

test("rechaza campos incorrectos y conserva no-store en errores del parser", async (t) => {
  const api = await startApi(t, {
    order: { findUnique: async () => ({ id: randomUUID(), orderStatus: "delivered" }) },
  });
  const path = tracking(randomBytes(32).toString("base64url")) + "/review";
  for (const body of [null, {}, { ...validReview, rating: 5.5 }, { ...validReview, rating: 6 },
    { ...validReview, comment: "   " }, { ...validReview, comment: "a".repeat(501) }, { ...validReview, status: "published" }]) {
    const response = await write(api, path, body);
    assert.equal(response.status, 422);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
  for (const [body, status, code] of [["{", 400, "INVALID_JSON"], [" ".repeat(JSON_BODY_LIMIT + 1), 413, "PAYLOAD_TOO_LARGE"]]) {
    const response = await api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});

test("rechaza Unicode malformado y controles bidireccionales antes de guardar", async (t) => {
  const api = await startApi(t, {
    order: { findUnique: async () => ({ id: randomUUID(), orderStatus: "delivered" }) },
    orderReview: { createMany: () => assert.fail("Un texto inválido no debe llegar a Prisma") },
  });
  const path = tracking(randomBytes(32).toString("base64url")) + "/review";
  for (const field of ["authorName", "comment"]) {
    for (const text of ["\uD800", "\uDC00", "Texto\u202E", "Texto\u2067"]) {
      const response = await write(api, path, { ...validReview, [field]: text });
      assert.equal(response.status, 422);
      assert.equal((await response.json()).error.details[0].field, field);
    }
  }
});

test("rechaza firmas inválidas y permite enviar la reseña sin firma", async (t) => {
  const token = randomBytes(32).toString("base64url");
  const orderId = randomUUID();
  const api = await startApi(t, {
    order: { findUnique: async () => ({ id: orderId, orderStatus: "delivered" }) },
    orderReview: {
      createMany: async ({ data }) => {
        assert.equal(data.authorName, null);
        assert.equal(data.comment, validReview.comment.trim());
        return { count: 1 };
      },
    },
  });
  const path = tracking(token) + "/review";
  for (const authorName of [123, "a".repeat(41), "Ana\nCocina"]) {
    const response = await write(api, path, { ...validReview, authorName });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).error.details[0].field, "authorName");
  }
  assert.equal((await write(api, path, validReview)).status, 201);
  assert.equal((await write(api, path, { ...validReview, authorName: "   " })).status, 201);
});

test("una cabecera de IP no altera el límite y la respuesta 429 lleva no-store", async (t) => {
  const api = await startApi(t, {
    order: { findUnique: () => assert.fail("Un token de formato inválido no consulta la base") },
  });
  const path = tracking("PM-EJEMPLO") + "/review";
  for (let attempt = 1; attempt <= 11; attempt++) {
    const forwardedIp = `192.0.2.${attempt}`;
    const response = await api(path, {
      method: "POST", headers: { "X-Real-IP": forwardedIp, "X-Forwarded-For": forwardedIp },
    });
    assert.equal(response.status, attempt <= 10 ? 404 : 429);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    if (attempt === 11) {
      assert.equal((await response.json()).error.code, "RATE_LIMITED");
      assert.ok(Number(response.headers.get("Retry-After")) > 0);
    }
  }
});

const databaseUrl = process.env.PACHAMOLE_REVIEWS_TEST_DATABASE_URL;
test("PostgreSQL conserva una reseña y solo expone las aprobadas hasta que se oculten", {
  skip: !databaseUrl && "Define PACHAMOLE_REVIEWS_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const name = getLocalDatabaseName(databaseUrl, "test");
  assert.match(name ?? "", /^pachamole_test_resenas(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, name);
  const api = await startApi(t, db);
  assert.equal(await db.order.count(), 0);
  const empty = await api(publicPath);
  assert.equal(empty.status, 200);
  assert.equal(empty.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await empty.json(), { reviews: [] });

  const username = `resenas-${randomUUID()}`;
  const password = randomBytes(24).toString("base64url");
  const admin = await db.admin.create({
    data: { username, active: true, passwordHash: await hashAdminPassword(password) },
  });
  const university = await db.university.upsert({
    where: { slug: "udi" }, create: { slug: "udi", name: "UDI" }, update: {},
  });
  const token = randomBytes(32).toString("base64url");
  const orderFields = {
    universityId: university.id, customerName: "Cliente de prueba", customerPhone: "70000000",
    deliveryReference: "Entrada de prueba", requestedFor: new Date(), foodTotalMinor: 1200, orderStatus: "delivered",
  };
  const order = await db.order.create({ data: {
    ...orderFields, publicId: `PM-${randomUUID()}`, payment: { create: {
      paymentStatus: "verified", verifiedAt: new Date(), verifiedBy: admin.id,
      creditedAmountMinor: orderFields.foodTotalMinor, bankReference: randomUUID(),
    } },
    trackingTokenHash: createHash("sha256").update(token).digest("hex"),
  } });
  const path = tracking(token);
  assert.equal((await (await api(path)).json()).reviewSubmitted, undefined);
  const signedReview = { ...validReview, authorName: "  Anita  " };
  const submissions = await Promise.all([
    write(api, path + "/review", signedReview), write(api, path + "/review", signedReview),
  ]);
  assert.deepEqual(submissions.map(({ status }) => status).sort(), [200, 201]);
  for (const response of submissions) assert.deepEqual(await response.json(), { reviewSubmitted: true });
  assert.equal(await db.orderReview.count({ where: { orderId: order.id } }), 1);
  assert.equal((await write(api, path + "/review", { ...validReview, authorName: "Otro alias" })).status, 200);
  assert.equal((await (await api(path)).json()).reviewSubmitted, true);
  assert.deepEqual(await (await api(publicPath)).json(), { reviews: [] });

  const login = await write(api, "/api/admin/login", { username, password });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("Set-Cookie").split(";")[0];
  const queue = await api(adminPath + "?status=pending&limit=1", { headers: { Cookie: cookie } });
  assert.equal(queue.status, 200);
  const { reviews, nextOffset } = await queue.json();
  assert.deepEqual(reviews.map(({ orderId, status, authorName }) => ({ orderId, status, authorName })), [
    { orderId: order.id, status: "pending", authorName: "Anita" },
  ]);
  assert.equal(nextOffset, null);

  const options = { cookie, method: "PATCH" };
  const moderate = (status, override) => write(api, `${adminPath}/${order.id}`, { status }, { ...options, ...override });
  assert.equal((await moderate("published", { requestOrigin: "http://localhost:5174" })).status, 403);
  assert.equal((await moderate("pending")).status, 422);
  const published = await moderate("published");
  assert.equal(published.status, 200);
  assert.deepEqual(await (await api(publicPath)).json(), {
    reviews: [{ rating: 5, comment: validReview.comment.trim(), authorName: "Anita" }],
  });
  assert.equal((await moderate("hidden")).status, 200);
  assert.deepEqual(await (await api(publicPath)).json(), { reviews: [] });
  assert.equal((await (await api(path)).json()).reviewSubmitted, true);

  for (let index = 0; index < 7; index++) {
    await db.order.create({ data: {
      ...orderFields, publicId: `PM-${randomUUID()}`, trackingTokenHash: randomUUID(),
      review: { create: { rating: 4, comment: `Reseña ${index}`, status: "published", createdAt: new Date(index * 1000) } },
    } });
  }
  const newest = await (await api(publicPath)).json();
  assert.deepEqual(newest.reviews, [6, 5, 4, 3, 2, 1].map((index) => ({ rating: 4, comment: `Reseña ${index}` })));
});
