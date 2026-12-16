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
import { getPaymentStorage } from "../src/modules/orders/payment-storage.js";
import { startPaymentStorageFixture } from "./helpers/payment-storage-fixture.js";

const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");

async function setup(t, paymentStorage) {
  const order = { id: randomUUID(), publicId: "PM-DEMO-001", orderStatus: "pending", foodTotalMinor: 1400 };
  const state = { paymentStatus: "pending", receipts: [], events: [], updates: 0 };
  const currentOrder = () => ({ ...order, payment: { paymentStatus: state.paymentStatus } });
  const db = {
    order: { findUnique: async ({ where }) => where.trackingTokenHash === tokenHash ? currentOrder() : null },
    receipt: { findUnique: async ({ where }) => state.receipts.find(({ storageKey }) => storageKey === where.storageKey) },
    $transaction: async (action, options) => {
      assert.deepEqual(options, { isolationLevel: "Serializable" });
      return action({
        $queryRaw: async (_query, id) => id === order.id ? [{ ...order, paymentStatus: state.paymentStatus }] : [],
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
  return { ...await startReceiptApp(t, db, paymentStorage), order, state, db };
}

async function startReceiptApp(t, db, paymentStorage) {
  const directory = await mkdtemp(join(tmpdir(), "pachamole-receipts-"));
  t.after(async () => {
    for (const name of await readdir(directory)) await unlink(join(directory, name));
    await rmdir(directory);
  });

  const configured = paymentStorage === undefined ? getPaymentStorage({ RECEIPT_STORAGE_DIR: directory }) : paymentStorage;
  const server = createApp(undefined, db, undefined, undefined, configured).listen(0, "127.0.0.1");
  await once(server, "listening");
  const close = () => new Promise((resolve) => server.close(resolve));
  t.after(close);
  const base = `http://127.0.0.1:${server.address().port}`;
  const tracking = (value) => `${base}/api/orders/track/${value}`;
  function upload(bytes, value = token) {
    const body = new FormData();
    if (bytes) body.append("receipt", new Blob([bytes], { type: "image/png" }), "cliente.png");
    return fetch(`${tracking(value)}/receipt`, { method: "POST", body, signal: AbortSignal.timeout(5000) });
  }
  return { directory, base, tracking, upload, close };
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

test("Storage privado conserva los bytes y el visor autoriza antes de leer, incluso tras reemplazar Express", async (t) => {
  const storage = await startPaymentStorageFixture(t);
  const receiptId = randomUUID();
  const original = await setup(t, storage.connect());
  const { db, order, state } = original;
  const bytes = await fakeImage("jpeg");
  storage.objects.set("qr/qr-pachamole.png", { bytes, contentType: "image/jpeg" });
  const qr = await fetch(`${original.tracking(token)}/payment-qr`);
  assert.equal(qr.status, 200);
  assert.equal(qr.headers.get("Content-Type"), "image/png");
  assert.equal((await original.upload(bytes)).status, 201);
  const [{ storageKey }] = state.receipts;
  const path = `comprobantes/${storageKey}`;
  const url = `/api/admin/orders/${order.id}/receipts/${receiptId}`;
  const Cookie = `pachamole_admin_session=${randomBytes(32).toString("base64url")}`;
  const findReference = db.receipt.findUnique;
  db.receipt.findUnique = async (query) => query.where.storageKey ? findReference(query) :
    (query.where.id === receiptId && query.where.paymentOrderId === order.id ? state.receipts[0] : null);
  db.adminSession = { findUnique: async () => ({
    adminId: randomUUID(), expiresAt: new Date(Date.now() + 60_000), lastActivityAt: new Date(),
  }) };
  assert.deepEqual(storage.objects.get(path), { bytes, contentType: "image/jpeg" });
  assert.deepEqual(await readdir(original.directory), []);
  assert.equal((await fetch(`${storage.origin}/storage/v1/object/public/pagos-privados/${path}`)).status, 401);
  assert.equal((await fetch(`${original.base}${url}`)).status, 401);
  const before = await fetch(`${original.base}${url}`, { headers: { Cookie } });
  assert.deepEqual(Buffer.from(await before.arrayBuffer()), bytes);
  await original.close();

  const replacement = await startReceiptApp(t, db, storage.connect());
  assert.notEqual(replacement.directory, original.directory);
  assert.equal((await fetch(`${replacement.base}${url}`)).status, 401);
  const read = () => fetch(`${replacement.base}${url}`, { headers: { Cookie } });
  const viewer = await read();
  assert.equal(viewer.status, 200);
  assert.equal(viewer.headers.get("Cache-Control"), "no-store");
  assert.equal(viewer.headers.get("Content-Disposition"), "inline");
  assert.equal(viewer.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual(Buffer.from(await viewer.arrayBuffer()), bytes);
  assert.equal(state.paymentStatus, "under_review");
  assert.equal(state.events[0].eventType, "receipt_uploaded");
  storage.faults.unavailable = true;
  assert.equal((await read()).status, 503);
  storage.faults.unavailable = false;
  storage.objects.delete(path);
  assert.equal((await read()).status, 404);
});

test("credenciales, cuota, disponibilidad y visibilidad impiden registrar una subida fallida", async (t) => {
  const storage = await startPaymentStorageFixture(t);
  const bytes = await fakeImage("png");
  const { upload, state, directory } = await setup(t, storage.connect());
  for (const fault of ["unavailable", "quota", "public"]) {
    storage.faults[fault] = true;
    const response = await upload(bytes);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, "MEDIA_STORAGE_UNAVAILABLE");
    storage.faults[fault] = false;
  }
  const badCredentials = await setup(t, storage.connect("sb_secret_incorrecta"));
  assert.equal((await badCredentials.upload(bytes)).status, 503);
  assert.equal(badCredentials.state.paymentStatus, "pending");

  const withoutStorage = getPaymentStorage({ NODE_ENV: "production", RECEIPT_STORAGE_DIR: directory });
  assert.equal(withoutStorage, null);
  const production = await setup(t, withoutStorage);
  assert.equal((await production.upload(bytes)).status, 503);
  assert.deepEqual(await readdir(production.directory), []);
  assert.equal(getPaymentStorage({ RAILWAY_ENVIRONMENT_ID: "synthetic" }), null);
  assert.equal(getPaymentStorage({ SUPABASE_MEDIA_SECRET_KEY: "invalid" }), null);
  assert.deepEqual(state.receipts, []);
  assert.deepEqual(state.events, []);
  assert.equal(state.paymentStatus, "pending");
  assert.equal(storage.objects.size, 0);
  assert.deepEqual(await readdir(directory), []);

  const key = randomUUID();
  const path = `comprobantes/${key}`;
  storage.objects.set(path, { bytes, contentType: "image/png" });
  await assert.rejects(storage.connect().writeReceipt(key, await fakeImage("jpeg"), "image/jpeg"));
  assert.deepEqual(storage.objects.get(path), { bytes, contentType: "image/png" });
});

test("compensa rechazos de BD y conserva el objeto cuando el resultado del commit o la referencia son inciertos", async (t) => {
  const storage = await startPaymentStorageFixture(t);
  const bytes = await fakeImage("png");
  const rejected = await setup(t, storage.connect());
  rejected.db.$transaction = async () => { throw new Error("Rollback antes de confirmar"); };
  assert.equal((await rejected.upload(bytes)).status, 500);
  assert.equal(storage.objects.size, 0);
  assert.equal(rejected.state.paymentStatus, "pending");

  storage.faults.remove = true;
  assert.equal((await rejected.upload(bytes)).status, 500);
  assert.equal(storage.objects.size, 1);
  storage.faults.remove = false;

  rejected.db.receipt.findUnique = async () => { throw new Error("Consulta de referencia indisponible"); };
  assert.equal((await rejected.upload(bytes)).status, 500);
  assert.equal(storage.objects.size, 2);

  const committed = await setup(t, storage.connect());
  const commit = committed.db.$transaction;
  committed.db.$transaction = async (...args) => { await commit(...args); throw new Error("Respuesta de commit perdida"); };
  assert.equal((await committed.upload(bytes)).status, 201);
  assert.equal(storage.objects.size, 3);
  assert.equal(committed.state.receipts.length, 1);

  const unknown = await setup(t, storage.connect());
  const transaction = unknown.db.$transaction;
  unknown.db.$transaction = async (...args) => {
    await transaction(...args);
    unknown.state.receipts.length = 0;
    unknown.state.events.length = 0;
    unknown.state.paymentStatus = "pending";
    throw new Error("Resultado de commit incierto");
  };
  assert.equal((await unknown.upload(bytes)).status, 500);
  assert.equal(storage.objects.size, 4);
  assert.equal(unknown.state.paymentStatus, "pending");
});

const databaseUrl = process.env.PACHAMOLE_ORDERS_TEST_DATABASE_URL;
test("PostgreSQL persiste el comprobante y respeta los cambios concurrentes del pedido y del pago", {
  skip: !databaseUrl && "Define PACHAMOLE_ORDERS_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, process.env.NODE_ENV);
  assert.ok(databaseName && /^pachamole_test(?:_|$)/.test(databaseName), "Usa una base local descartable pachamole_test");
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const uploadDb = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => Promise.all([db.$disconnect(), uploadDb.$disconnect()]));
  await assertLocalDatabase(db, databaseName);

  const university = await db.university.upsert({
    where: { slug: "udi" }, create: { slug: "udi", name: "UDI" }, update: {},
  });
  const admin = await db.admin.create({ data: { active: true } });
  async function createPendingOrder(paymentStatus = "pending") {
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
      payment: { create: { paymentStatus } },
    } });
    return { ...order, trackingToken };
  }

  const order = await createPendingOrder();
  let changeDuringUpload;
  const appDb = {
    order: uploadDb.order,
    receipt: uploadDb.receipt,
    $transaction(action, options) {
      return uploadDb.$transaction(async (tx) => {
        await changeDuringUpload?.(tx);
        return action(tx);
      }, options);
    },
  };
  const { directory, upload } = await startReceiptApp(t, appDb);
  await t.test("rechaza contenido ajeno a una imagen anunciado como PNG sin persistir cambios", async () => {
    const paymentRecord = () => db.payment.findUniqueOrThrow({
      where: { orderId: order.id }, include: { receipts: true },
    });
    const before = await paymentRecord();
    assert.equal(before.paymentStatus, "pending");
    assert.deepEqual(before.receipts, []);

    const executablePrefix = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(62)]);
    for (const bytes of ["Comprobante ficticio en texto plano.", executablePrefix]) {
      const response = await upload(bytes, order.trackingToken);
      assert.equal(response.status, 415);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.equal((await response.json()).error.code, "UNSUPPORTED_MEDIA_TYPE");
      assert.deepEqual(await paymentRecord(), before);
      assert.equal(await db.auditEvent.count({ where: { orderId: order.id } }), 0);
      assert.deepEqual(await readdir(directory), []);
    }
  });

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

  async function assertConflict(racingOrder, initialPaymentStatus, commitChange) {
    const filesBeforeUpload = (await readdir(directory)).sort();
    let changeCommitted = false;
    changeDuringUpload = async (tx) => {
      // Pin the upload's snapshot before the other connection commits its change.
      const snapshot = await tx.order.findUniqueOrThrow({
        where: { id: racingOrder.id }, include: { payment: true },
      });
      assert.equal(snapshot.orderStatus, "pending");
      assert.equal(snapshot.payment.paymentStatus, initialPaymentStatus);
      assert.equal((await readdir(directory)).length, filesBeforeUpload.length + 1);
      await commitChange();
      changeCommitted = true;
    };
    const raced = await upload(bytes, racingOrder.trackingToken);
    assert.equal(changeCommitted, true);
    assert.equal(raced.status, 409);
    assert.equal((await raced.json()).error.code, "CONFLICT");
    assert.equal(await db.receipt.count({ where: { paymentOrderId: racingOrder.id } }), 0);
    assert.equal(await db.auditEvent.count({
      where: { orderId: racingOrder.id, eventType: "receipt_uploaded" },
    }), 0);
    assert.deepEqual((await readdir(directory)).sort(), filesBeforeUpload);
  }

  for (const initialPaymentStatus of ["pending", "under_review"]) {
    await t.test(`conserva verified si se verifica durante una subida con pago ${initialPaymentStatus}`, async () => {
      const racingOrder = await createPendingOrder(initialPaymentStatus);
      const verification = {
        paymentStatus: "verified",
        verifiedAt: new Date(),
        verifiedBy: admin.id,
        creditedAmountMinor: racingOrder.foodTotalMinor,
      };
      await assertConflict(racingOrder, initialPaymentStatus, () => db.payment.update({
        where: { orderId: racingOrder.id }, data: verification,
      }));
      const verified = await db.payment.findUniqueOrThrow({
        where: { orderId: racingOrder.id },
        select: { paymentStatus: true, verifiedAt: true, verifiedBy: true, creditedAmountMinor: true },
      });
      assert.deepEqual(verified, verification);
    });
  }

  await t.test("conserva cancelled si se cancela el pedido durante la subida", async () => {
    const racingOrder = await createPendingOrder("under_review");
    await assertConflict(racingOrder, "under_review", () => db.order.update({
      where: { id: racingOrder.id }, data: { orderStatus: "cancelled" },
    }));
    const cancelled = await db.order.findUniqueOrThrow({
      where: { id: racingOrder.id }, include: { payment: true },
    });
    assert.equal(cancelled.orderStatus, "cancelled");
    assert.equal(cancelled.payment.paymentStatus, "under_review");
  });
});
