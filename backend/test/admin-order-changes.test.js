import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";

const origin = "http://localhost:5173";
const foodTotalMinor = 2800;
const verify = (bankReference) => ({ paymentStatus: "verified", creditedAmountMinor: foodTotalMinor, bankReference });
const cancel = { orderStatus: "cancelled", reason: "Incidencia de operación" };
const latePayment = (bankReference) => ({
  ...verify(bankReference), paymentStatus: "refund_pending", reason: "Abono identificado después de cancelar",
});

async function start(t, db) {
  const server = createApp(undefined, db, { origin }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, options);
}

async function json(response, status) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  return body;
}

function patch(api, id, resource, Cookie, payload, Origin = origin) {
  return api(`/admin/orders/${id}/${resource}`, {
    method: "PATCH",
    headers: { Origin, "Content-Type": "application/json", ...(Cookie && { Cookie }) },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

test("ambos cambios requieren sesión y origen antes de procesar el JSON", async (t) => {
  const api = await start(t, {});
  const id = randomUUID();
  for (const resource of ["payment", "status"]) {
    assert.equal((await json(await patch(api, id, resource, null, "{"), 401)).error.code, "ADMIN_SESSION_REQUIRED");
    assert.equal((await json(await patch(api, id, resource, null, "{", "http://localhost:5174"), 403)).error.code,
      "ADMIN_ORIGIN_FORBIDDEN");
  }
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_ORDER_CHANGES_TEST_DATABASE_URL;
test("verificación bancaria, incidencias y cancelación con Express y PostgreSQL", {
  skip: !databaseUrl && "Define PACHAMOLE_ADMIN_ORDER_CHANGES_TEST_DATABASE_URL con una base local vacía y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, "test");
  assert.match(databaseName ?? "", /^pachamole_test_admin_order_changes(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  await assertLocalDatabase(db, databaseName);
  assert.equal(await db.order.count(), 0, "Usa una base de pruebas vacía");

  // Pause one request after PostgreSQL has read both states, while the other commits.
  let heldRead;
  const httpDb = db.$extends({ query: { order: {
    async findUnique({ args, query }) {
      const order = await query(args);
      if (heldRead?.id === args.where.id && args.select?.payment?.select?.bankReference) {
        const { entered, release } = heldRead;
        heldRead = undefined;
        entered.resolve();
        await release.promise;
      }
      return order;
    },
  } } });
  const api = await start(t, httpDb);

  const originalStorage = process.env.RECEIPT_STORAGE_DIR;
  const directory = await mkdtemp(join(tmpdir(), "pachamole-admin-order-changes-"));
  process.env.RECEIPT_STORAGE_DIR = directory;
  t.after(async () => {
    if (originalStorage === undefined) delete process.env.RECEIPT_STORAGE_DIR;
    else process.env.RECEIPT_STORAGE_DIR = originalStorage;
    await rm(directory, { recursive: true });
  });

  const university = await db.university.create({ data: { slug: "udi", name: "UDI" } });
  const password = randomBytes(24).toString("base64url");
  const passwordHash = await hashAdminPassword(password);

  async function login(username) {
    const admin = await db.admin.create({ data: { username, passwordHash, active: true } });
    const response = await api("/admin/login", {
      method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    await json(response, 200);
    return { id: admin.id, cookie: response.headers.get("Set-Cookie").split(";", 1)[0] };
  }

  const [admin, secondAdmin] = await Promise.all([login("pagos-demo"), login("revision-demo")]);

  async function makeOrder(label, paymentStatus = "under_review", orderStatus = "pending") {
    const token = randomBytes(32).toString("base64url");
    const order = await db.order.create({ data: {
      publicId: `PM-${label}`,
      trackingTokenHash: createHash("sha256").update(token).digest("hex"),
      universityId: university.id,
      customerName: "Cliente de prueba", customerPhone: "70000000", deliveryReference: "Entrada",
      requestedFor: new Date(), orderStatus, foodTotalMinor,
      ...(paymentStatus && { payment: { create: { paymentStatus } } }),
      auditEvents: { create: { actorType: "customer", eventType: "order_created", entityType: "order", toStatus: "pending" } },
    } });
    return { ...order, token };
  }

  const changePayment = (order, input, actor = admin) => patch(api, order.id, "payment", actor.cookie, input);
  const changeStatus = (order, input = cancel, actor = admin) => patch(api, order.id, "status", actor.cookie, input);
  const queue = async (query) => json(await api(`/admin/orders?${query}`, { headers: { Cookie: admin.cookie } }), 200);
  const paymentOf = ({ id }) => db.payment.findUniqueOrThrow({ where: { orderId: id } });
  const adminEvents = ({ id }) => db.auditEvent.findMany({ where: { orderId: id, actorType: "admin" } });

  async function overlap(order, startFirst, commitFirst) {
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    heldRead = { id: order.id, entered, release };
    const first = startFirst();
    try {
      await Promise.race([entered.promise, first.then((response) => {
        throw new Error(`La primera solicitud terminó antes de pausar la lectura (${response.status}).`);
      })]);
      await commitFirst();
    } finally {
      heldRead = undefined;
      release.resolve();
    }
    return first;
  }

  await t.test("valida JSON, referencia, motivo e importe y deja intactos los eventos", async () => {
    const order = await makeOrder("VALIDACION");
    assert.equal((await json(await changePayment(order, "{"), 400)).error.code, "INVALID_JSON");
    for (const [input, fields] of [
      [null, ["body"]],
      [{ paymentStatus: "otro" }, ["paymentStatus"]],
      [{ ...verify(""), creditedAmountMinor: "2800" }, ["creditedAmountMinor", "bankReference"]],
      [{ ...verify("abono\u0000"), creditedAmountMinor: 1.5 }, ["creditedAmountMinor", "bankReference"]],
      [{ paymentStatus: "issue", reason: "  " }, ["reason"]],
      [{ paymentStatus: "under_review" }, ["reason"]],
    ]) {
      const { error } = await json(await changePayment(order, input), 422);
      assert.equal(error.code, "VALIDATION_ERROR");
      assert.deepEqual(error.details.map(({ field }) => field), fields);
    }
    for (const id of [randomUUID(), "%E0%A4%A"]) {
      assert.equal((await json(await changePayment({ id }, verify("ABONO-1")), 404)).error.code, "NOT_FOUND");
    }
    assert.equal((await json(await changePayment(order, { ...verify("ABONO-1"), creditedAmountMinor: 3300 }), 409)).error.code,
      "CONFLICT");
    assert.equal((await paymentOf(order)).paymentStatus, "under_review");
    assert.deepEqual(await adminEvents(order), []);
  });

  await t.test("verifica solo una vez, conserva el pedido y rechaza una referencia asignada a otro pedido", async () => {
    const order = await makeOrder("VERIFICACION", "under_review", "scheduled");
    const expected = { publicId: order.publicId, orderStatus: "scheduled", paymentStatus: "verified" };
    assert.deepEqual(await json(await changePayment(order, { ...verify("  ABONO-1  "), adminId: secondAdmin.id }), 200), expected);
    const payment = await paymentOf(order);
    const [event] = await adminEvents(order);
    assert.equal(payment.verifiedBy, admin.id);
    assert.equal(payment.bankReference, "ABONO-1");
    assert.equal(payment.creditedAmountMinor, foodTotalMinor);
    assert.equal(event.eventType, "payment_verified");
    assert.equal(event.adminId, admin.id);
    assert.equal(event.fromStatus, "under_review");
    assert.equal(event.toStatus, "verified");
    assert.deepEqual(event.occurredAt, payment.verifiedAt);
    assert.deepEqual(event.details, { creditedAmountMinor: foodTotalMinor, bankReference: "ABONO-1" });

    assert.deepEqual(await json(await changePayment(order, verify("ABONO-1"), secondAdmin), 200), expected);
    await json(await changePayment(order, verify("OTRO-ABONO")), 409);
    assert.deepEqual(await paymentOf(order), payment);
    assert.deepEqual(await adminEvents(order), [event]);

    const other = await makeOrder("REFERENCIA-DUPLICADA");
    const { error } = await json(await changePayment(other, verify("ABONO-1")), 409);
    assert.match(error.message, /referencia bancaria/);
    assert.equal((await paymentOf(other)).paymentStatus, "under_review");
    assert.deepEqual(await adminEvents(other), []);
  });

  await t.test("marca y reabre una incidencia con motivo y verifica un abono sin referencia", async () => {
    const order = await makeOrder("INCIDENCIA");
    for (const [paymentStatus, reason, eventType, fromStatus] of [
      ["issue", "No figura en banca", "payment_issue_marked", "under_review"],
      ["under_review", "Volver a cotejar", "payment_review_reopened", "issue"],
      ["issue", "Importe inconsistente", "payment_issue_marked", "under_review"],
    ]) {
      const body = await json(await changePayment(order, { paymentStatus, reason: ` ${reason} ` }), 200);
      assert.equal(body.paymentStatus, paymentStatus);
      assert.equal(body.orderStatus, "pending");
      assert.ok((await adminEvents(order)).some((event) => event.eventType === eventType &&
        event.fromStatus === fromStatus && event.toStatus === paymentStatus && event.reason === reason && event.adminId === admin.id));
    }
    await json(await changePayment(order, verify()), 200);
    assert.equal((await paymentOf(order)).bankReference, null);
    assert.ok((await adminEvents(order)).some((event) => event.eventType === "payment_verified" && event.fromStatus === "issue"));
  });

  await t.test("solo un pedido cancelado admite registrar un abono posterior", async () => {
    const open = await makeOrder("ABIERTO-PENDIENTE", "pending");
    await json(await changePayment(open, verify()), 409);
    await json(await changePayment(open, latePayment()), 409);
    assert.deepEqual(await adminEvents(open), []);

    const order = await makeOrder("ABONO-POSTERIOR", "under_review", "cancelled");
    await json(await changePayment(order, verify("ABONO-TARDE")), 409);
    await json(await changePayment(order, latePayment("ABONO-1")), 409);
    await json(await changePayment(order, { ...latePayment("ABONO-TARDE"), creditedAmountMinor: 2799 }), 409);
    assert.deepEqual(await adminEvents(order), []);
    const expected = { publicId: order.publicId, orderStatus: "cancelled", paymentStatus: "refund_pending" };
    assert.deepEqual(await json(await changePayment(order, latePayment("ABONO-TARDE")), 200), expected);
    const payment = await paymentOf(order);
    const [event] = await adminEvents(order);
    assert.equal(payment.paymentStatus, "refund_pending");
    assert.equal(payment.bankReference, "ABONO-TARDE");
    assert.equal(payment.verifiedBy, admin.id);
    assert.equal(event.eventType, "payment_refund_pending");
    assert.equal(event.fromStatus, "under_review");
    assert.equal(event.toStatus, "refund_pending");
    assert.equal(event.reason, latePayment().reason);
    assert.deepEqual(event.details, { creditedAmountMinor: foodTotalMinor, bankReference: "ABONO-TARDE" });
    assert.deepEqual(await json(await changePayment(order, latePayment("ABONO-TARDE"), secondAdmin), 200), expected);
    assert.deepEqual(await paymentOf(order), payment);
    assert.deepEqual(await adminEvents(order), [event]);
  });

  await t.test("valida el motivo, rechaza preparación y conserva la cancelación original", async () => {
    const order = await makeOrder("CANCELACION-PENDIENTE", "pending");
    const delivered = await makeOrder("ENTREGADO", "issue", "delivered");
    await json(await changeStatus(order, "{"), 400);
    const { error } = await json(await changeStatus(order, { ...cancel, reason: " " }), 422);
    assert.deepEqual(error.details.map(({ field }) => field), ["reason"]);
    await json(await changeStatus(order, { orderStatus: "preparing" }), 409);
    await json(await changeStatus(delivered), 409);
    await json(await changePayment(delivered, verify()), 409);
    await json(await changeStatus({ id: randomUUID() }), 404);
    assert.deepEqual(await adminEvents(delivered), []);
    assert.deepEqual(await adminEvents(order), []);

    const before = await queue("view=active");
    assert.ok(before.orders.some(({ id }) => id === order.id));
    assert.deepEqual(await json(await changeStatus(order, { ...cancel, reason: ` ${cancel.reason} ` }), 200), {
      publicId: order.publicId, orderStatus: "cancelled", paymentStatus: "pending",
    });
    await json(await changeStatus(order, { ...cancel, reason: "Otro motivo" }, secondAdmin), 409);
    const events = await adminEvents(order);
    assert.equal(events.length, 1);
    const [event] = events;
    assert.equal(event.eventType, "order_cancelled");
    assert.equal(event.fromStatus, "pending");
    assert.equal(event.toStatus, "cancelled");
    assert.equal(event.reason, cancel.reason);
    assert.equal(event.adminId, admin.id);
    assert.ok(!(await queue("view=active")).orders.some(({ id }) => id === order.id));
    const history = await queue("view=history&orderStatus=cancelled");
    assert.equal(history.orders.find(({ id }) => id === order.id).paymentStatus, "pending");
    assert.equal(history.attentionCount, before.attentionCount);

    const legacyOrder = await makeOrder("SIN-REGISTRO-PAGO", null);
    await json(await changePayment(legacyOrder, verify()), 404);
    assert.equal((await json(await changeStatus(legacyOrder), 200)).paymentStatus, null);
  });

  await t.test("cancela un pago verificado, conserva abono y comprobante y actualiza la cola del #45", async () => {
    const order = await makeOrder("CANCELACION-VERIFICADA", "pending");
    const tracking = `/orders/track/${order.token}`;
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } }).png().toBuffer();
    const form = new FormData();
    form.append("receipt", new Blob([png], { type: "image/png" }), "prueba.png");
    const upload = await json(await api(`${tracking}/receipt`, { method: "POST", body: form }), 201);
    assert.equal(upload.paymentStatus, "under_review");
    assert.equal(upload.orderStatus, "pending");
    await json(await changeStatus(order, { orderStatus: "preparing" }), 409);
    await json(await changePayment(order, verify("ABONO-CANCELADO")), 200);
    await json(await changeStatus(order, { orderStatus: "preparing" }), 409);
    const original = await paymentOf(order);
    const before = await queue("view=active");
    const active = before.orders.find(({ id }) => id === order.id);
    assert.equal(active.paymentStatus, "verified");
    assert.equal(active.receipts.length, 1);

    const expected = { publicId: order.publicId, orderStatus: "cancelled", paymentStatus: "refund_pending" };
    assert.deepEqual(await json(await changeStatus(order, cancel, secondAdmin), 200), expected);
    assert.deepEqual(await paymentOf(order), { ...original, paymentStatus: "refund_pending" });
    assert.deepEqual(await json(await api(tracking), 200), { ...expected, foodTotalMinor });
    const events = await adminEvents(order);
    assert.equal(events.length, 3);
    assert.equal(events.find(({ eventType }) => eventType === "payment_verified").adminId, admin.id);
    for (const [eventType, fromStatus, toStatus] of [
      ["order_cancelled", "pending", "cancelled"], ["payment_refund_pending", "verified", "refund_pending"],
    ]) {
      const event = events.find((row) => row.eventType === eventType);
      assert.equal(event.adminId, secondAdmin.id);
      assert.equal(event.reason, cancel.reason);
      assert.equal(event.fromStatus, fromStatus);
      assert.equal(event.toStatus, toStatus);
    }
    assert.equal(await db.auditEvent.count({ where: { orderId: order.id } }), 5);
    const activeAfter = await queue("view=active");
    assert.ok(!activeAfter.orders.some(({ id }) => id === order.id));
    assert.equal(activeAfter.attentionCount, before.attentionCount + 1);
    const history = await queue("view=history&paymentStatus=refund_pending");
    assert.equal(history.attentionCount, activeAfter.attentionCount);
    assert.deepEqual(history.orders.find(({ id }) => id === order.id).receipts, active.receipts);
    const { receiptId } = active.receipts[0];
    const receipt = await api(`/admin/orders/${order.id}/receipts/${receiptId}`, { headers: { Cookie: admin.cookie } });
    assert.equal(receipt.status, 200);
    assert.deepEqual(Buffer.from(await receipt.arrayBuffer()), png);
    const other = await makeOrder("REFERENCIA-RESERVADA");
    await json(await changePayment(other, verify("ABONO-CANCELADO")), 409);
  });

  await t.test("verificaciones simultáneas equivalentes guardan un solo evento", async () => {
    const order = await makeOrder("VERIFICACION-DOBLE");
    const response = await overlap(order, () => changePayment(order, verify("ABONO-DOBLE"), secondAdmin), async () => {
      await json(await changePayment(order, verify("ABONO-DOBLE")), 200);
    });
    await json(response, 200);
    assert.equal((await paymentOf(order)).verifiedBy, admin.id);
    assert.deepEqual((await adminEvents(order)).map(({ eventType }) => eventType), ["payment_verified"]);
  });

  await t.test("una referencia concurrente solo puede respaldar un pedido", async () => {
    const first = await makeOrder("REFERENCIA-COMPETIDA-A");
    const second = await makeOrder("REFERENCIA-COMPETIDA-B");
    const confirmation = verify("ABONO-COMPETIDO");
    const response = await overlap(first, () => changePayment(first, confirmation), async () => {
      await json(await changePayment(second, confirmation), 200);
    });
    const { error } = await json(response, 409);
    assert.match(error.message, /referencia bancaria/);
    assert.equal((await paymentOf(first)).paymentStatus, "under_review");
    assert.deepEqual(await adminEvents(first), []);
    assert.equal((await paymentOf(second)).bankReference, confirmation.bankReference);
  });

  await t.test("si la verificación confirma primero, cancelar deriva el abono a reembolso", async () => {
    const order = await makeOrder("VERIFICACION-PRIMERO");
    const response = await overlap(order, () => changeStatus(order, cancel, secondAdmin), async () => {
      await json(await changePayment(order, verify("ABONO-PRIMERO")), 200);
    });
    assert.deepEqual(await json(response, 200), {
      publicId: order.publicId, orderStatus: "cancelled", paymentStatus: "refund_pending",
    });
    const payment = await paymentOf(order);
    assert.equal(payment.verifiedBy, admin.id);
    assert.equal(payment.creditedAmountMinor, foodTotalMinor);
    assert.equal(payment.bankReference, "ABONO-PRIMERO");
    assert.deepEqual((await adminEvents(order)).map(({ eventType }) => eventType).sort(),
      ["order_cancelled", "payment_refund_pending", "payment_verified"]);
  });

  await t.test("si la cancelación confirma primero, la verificación se rechaza y se puede registrar el abono posterior", async () => {
    const order = await makeOrder("CANCELACION-PRIMERO");
    const response = await overlap(order, () => changePayment(order, verify("ABONO-EN-CARRERA")), async () => {
      assert.equal((await json(await changeStatus(order, cancel, secondAdmin), 200)).paymentStatus, "under_review");
    });
    await json(response, 409);
    assert.deepEqual((await adminEvents(order)).map(({ eventType }) => eventType), ["order_cancelled"]);
    assert.equal((await paymentOf(order)).paymentStatus, "under_review");
    assert.deepEqual(await json(await changePayment(order, latePayment("ABONO-EN-CARRERA")), 200), {
      publicId: order.publicId, orderStatus: "cancelled", paymentStatus: "refund_pending",
    });
    assert.equal((await paymentOf(order)).bankReference, "ABONO-EN-CARRERA");
    assert.deepEqual((await adminEvents(order)).map(({ eventType }) => eventType).sort(),
      ["order_cancelled", "payment_refund_pending"]);
  });
});
