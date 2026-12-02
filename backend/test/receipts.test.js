import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";

const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");

async function setup(t) {
  const order = { id: "order-test", publicId: "PM-DEMO-001", orderStatus: "pending" };
  const state = { paymentStatus: "pending", receipts: [], events: [], updates: 0 };
  const currentOrder = () => ({ ...order, payment: { paymentStatus: state.paymentStatus } });
  const db = {
    order: { findUnique: async ({ where }) => where.trackingTokenHash === tokenHash ? currentOrder() : null },
    $transaction: async (action, options) => {
      assert.deepEqual(options, { isolationLevel: "Serializable" });
      return action({
        order: { findUnique: async ({ where }) => where.id === order.id ? currentOrder() : null },
        payment: { update: async ({ where, data }) => {
          assert.equal(where.orderId, order.id);
          state.updates++;
          state.paymentStatus = data.paymentStatus;
        } },
        receipt: { create: async ({ data }) => {
          state.receipts.push(data);
          return { id: "receipt-test" };
        } },
        auditEvent: { create: async ({ data }) => state.events.push(data) },
      });
    },
  };
  return { ...await startReceiptApp(t, db), order, state, db };
}

async function startReceiptApp(t, db) {
  const directory = await mkdtemp(join(tmpdir(), "pachamole-receipts-"));
  const previousDirectory = process.env.RECEIPT_STORAGE_DIR;
  process.env.RECEIPT_STORAGE_DIR = directory;
  t.after(async () => {
    if (previousDirectory === undefined) delete process.env.RECEIPT_STORAGE_DIR;
    else process.env.RECEIPT_STORAGE_DIR = previousDirectory;
    for (const name of await readdir(directory)) await unlink(join(directory, name));
    await rmdir(directory);
  });

  const server = createApp(undefined, db).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const tracking = (value) => `${base}/api/orders/track/${value}`;
  function upload(bytes, value = token) {
    const body = new FormData();
    if (bytes) body.append("receipt", new Blob([bytes], { type: "image/png" }), "cliente.png");
    return fetch(`${tracking(value)}/receipt`, { method: "POST", body, signal: AbortSignal.timeout(5000) });
  }
  return { directory, base, tracking, upload };
}

function fakeImage(format) {
  return sharp({ create: { width: 2, height: 2, channels: 3, background: "#C08040" } })
    .toFormat(format).toBuffer();
}

test("guarda PNG y JPG privados, asocia cada adjunto y mueve el pago una sola vez", async (t) => {
  const { directory, order, state, base, tracking, upload } = await setup(t);
  for (const format of ["png", "jpeg"]) {
    const bytes = await fakeImage(format);
    const response = await upload(bytes);
    assert.equal(response.status, 201);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), {
      publicId: order.publicId, orderStatus: "pending", paymentStatus: "under_review",
    });
    const { storageKey, ...metadata } = state.receipts.at(-1);
    assert.match(storageKey, /^[\da-f-]{36}$/);
    assert.deepEqual(metadata, { paymentOrderId: order.id, contentType: `image/${format}`, sizeBytes: bytes.length });
    assert.deepEqual(await readFile(join(directory, storageKey)), bytes);
    for (const url of [
      `${tracking(token)}/receipt`, `${tracking(token)}/receipt/${storageKey}`,
      `${base}/receipts/${storageKey}`, `${base}/api/receipts/${storageKey}`,
    ]) assert.equal((await fetch(url)).status, 404);
  }
  assert.equal(state.updates, 1);
  assert.equal((await readdir(directory)).length, 2);
  assert.deepEqual(state.events.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
    ["pending", "under_review"], ["under_review", "under_review"],
  ]);
});

test("rechaza HTML, SVG y PNG truncado aunque se anuncien como PNG", async (t) => {
  const { directory, state, upload } = await setup(t);
  for (const bytes of [
    "<html><body>falso</body></html>",
    '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>',
    (await fakeImage("png")).subarray(0, 36),
  ]) {
    const response = await upload(bytes);
    assert.equal(response.status, 415);
    assert.equal((await response.json()).error.code, "UNSUPPORTED_MEDIA_TYPE");
  }
  assert.deepEqual(await readdir(directory), []);
  assert.equal(state.paymentStatus, "pending");
});

test("rechaza un archivo superior a 5 MiB, un campo ausente y tokens inválidos o desconocidos", async (t) => {
  const { directory, state, upload } = await setup(t);
  const bytes = Buffer.alloc(5 * 1024 * 1024 + 1);
  (await fakeImage("png")).copy(bytes);
  const oversized = await upload(bytes);
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).error.code, "PAYLOAD_TOO_LARGE");
  assert.equal((await upload()).status, 422);
  for (const value of ["token-corto", "%E0%A4%A", randomBytes(32).toString("base64url")]) {
    const missing = await upload(bytes, value);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: { code: "NOT_FOUND", message: "Pedido no encontrado." } });
  }
  assert.deepEqual(await readdir(directory), []);
  assert.deepEqual(state.receipts, []);
});

test("bloquea un pedido cancelado o un pago verificado y retira el archivo si falla la transacción", async (t) => {
  const { directory, order, state, db, upload } = await setup(t);
  const bytes = await fakeImage("png");
  order.orderStatus = "cancelled";
  assert.equal((await upload(bytes)).status, 409);
  order.orderStatus = "pending";
  state.paymentStatus = "verified";
  assert.equal((await upload(bytes)).status, 409);
  state.paymentStatus = "pending";
  db.$transaction = async () => {
    assert.equal((await readdir(directory)).length, 1);
    throw new Error("Fallo de prueba");
  };
  assert.equal((await upload(bytes)).status, 500);
  assert.deepEqual(await readdir(directory), []);
  assert.deepEqual(state.receipts, []);
  assert.equal(state.paymentStatus, "pending");
});

const databaseUrl = process.env.PACHAMOLE_ORDERS_TEST_DATABASE_URL;
test("PostgreSQL persiste el comprobante y la auditoría y conserva una verificación concurrente", {
  skip: !databaseUrl && "Define PACHAMOLE_ORDERS_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, process.env.NODE_ENV);
  assert.ok(databaseName && /^pachamole_test(?:_|$)/.test(databaseName), "Usa una base local descartable pachamole_test");
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, databaseName);

  const university = await db.university.upsert({
    where: { slug: "udi" }, create: { slug: "udi", name: "UDI" }, update: {},
  });
  const admin = await db.admin.create({ data: { active: true } });
  async function createPendingOrder() {
    const trackingToken = randomBytes(32).toString("base64url");
    const order = await db.order.create({ data: {
      publicId: `PM-${randomUUID()}`,
      trackingTokenHash: createHash("sha256").update(trackingToken).digest("hex"),
      universityId: university.id,
      customerName: "Cliente ficticio",
      customerPhone: "70000000",
      deliveryReference: "Entrada de prueba",
      requestedFor: new Date(Date.now() + 86_400_000),
      foodTotalMinor: 1400,
      payment: { create: {} },
    } });
    return { ...order, trackingToken };
  }

  const order = await createPendingOrder();
  const racingOrder = await createPendingOrder();
  const verifiedAt = new Date();
  let verificationCommitted = false;
  const appDb = db.$extends({ query: { payment: {
    async update({ args, query }) {
      if (args.where.orderId === racingOrder.id) {
        // The upload has read pending inside its transaction. Commit on another connection before its UPDATE.
        await db.payment.update({
          where: { orderId: racingOrder.id },
          data: {
            paymentStatus: "verified",
            verifiedAt,
            verifiedBy: admin.id,
            creditedAmountMinor: racingOrder.foodTotalMinor,
          },
        });
        verificationCommitted = true;
      }
      return query(args);
    },
  } } });
  const { directory, upload } = await startReceiptApp(t, appDb);
  const bytes = await fakeImage("png");
  const response = await upload(bytes, order.trackingToken);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    publicId: order.publicId, orderStatus: "pending", paymentStatus: "under_review",
  });

  const payment = await db.payment.findUniqueOrThrow({
    where: { orderId: order.id }, include: { receipts: true },
  });
  assert.equal(payment.paymentStatus, "under_review");
  assert.equal(payment.receipts.length, 1);
  const [receipt] = payment.receipts;
  assert.equal(receipt.paymentOrderId, order.id);
  assert.equal(receipt.contentType, "image/png");
  assert.equal(receipt.sizeBytes, bytes.length);
  assert.deepEqual(await readFile(join(directory, receipt.storageKey)), bytes);
  const events = await db.auditEvent.findMany({
    where: { orderId: order.id },
    select: { actorType: true, eventType: true, entityType: true, fromStatus: true, toStatus: true, details: true },
  });
  assert.deepEqual(events, [{
    actorType: "customer", eventType: "receipt_uploaded", entityType: "payment",
    fromStatus: "pending", toStatus: "under_review", details: { receiptId: receipt.id },
  }]);

  const raced = await upload(bytes, racingOrder.trackingToken);
  assert.equal(verificationCommitted, true);
  assert.equal(raced.status, 409);
  assert.equal((await raced.json()).error.code, "CONFLICT");
  const verified = await db.payment.findUniqueOrThrow({
    where: { orderId: racingOrder.id }, include: { receipts: true },
  });
  assert.equal(verified.paymentStatus, "verified");
  assert.equal(verified.verifiedBy, admin.id);
  assert.deepEqual(verified.verifiedAt, verifiedAt);
  assert.equal(verified.creditedAmountMinor, racingOrder.foodTotalMinor);
  assert.deepEqual(verified.receipts, []);
  assert.equal(await db.auditEvent.count({ where: { orderId: racingOrder.id } }), 0);
  assert.deepEqual(await readdir(directory), [receipt.storageKey]);
});
