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

test("los cambios administrativos requieren sesión y origen antes de procesar el JSON", async (t) => {
  const api = await start(t, {});
  const id = randomUUID();
  for (const resource of ["payment", "status", "delivery"]) {
    assert.equal((await json(await patch(api, id, resource, null, "{"), 401)).error.code, "ADMIN_SESSION_REQUIRED");
    assert.equal((await json(await patch(api, id, resource, null, "{", "http://localhost:5174"), 403)).error.code,
      "ADMIN_ORIGIN_FORBIDDEN");
  }
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_ORDER_CHANGES_TEST_DATABASE_URL;
test("cambios de pago y de pedido con Express y PostgreSQL", {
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
  let failAuditFor;
  const httpDb = db.$extends({ query: {
    order: {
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
    },
    auditEvent: {
      create({ args, query }) {
        if (args.data.orderId === failAuditFor) {
          // PostgreSQL rejects an admin event with no adminId.
          return query({ ...args, data: { ...args.data, adminId: null } });
        }
        return query(args);
      },
    },
  } });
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

  async function makeOrder(label, paymentStatus = "under_review", orderStatus = "pending", requestedFor = new Date()) {
    const token = randomBytes(32).toString("base64url");
    const order = await db.order.create({ data: {
      publicId: `PM-${label}`,
      trackingTokenHash: createHash("sha256").update(token).digest("hex"),
      universityId: university.id,
      customerName: "Cliente de prueba", customerPhone: "70000000", deliveryReference: "Entrada",
      requestedFor, orderStatus, foodTotalMinor,
      ...(paymentStatus && { payment: { create: { paymentStatus } } }),
      auditEvents: { create: { actorType: "customer", eventType: "order_created", entityType: "order", toStatus: "pending" } },
    } });
    return { ...order, token };
  }

  const changePayment = (order, input, actor = admin) => patch(api, order.id, "payment", actor.cookie, input);
  const changeStatus = (order, input = cancel, actor = admin) => patch(api, order.id, "status", actor.cookie, input);
  const queue = async (query) => json(await api(`/admin/orders?${query}`, { headers: { Cookie: admin.cookie } }), 200);
  const paymentOf = ({ id }) => db.payment.findUniqueOrThrow({ where: { orderId: id } });
  const adminEvents = ({ id }) => db.auditEvent.findMany({
    where: { orderId: id, actorType: "admin" }, orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
  });
  const statusOf = async ({ id }) => (await db.order.findUniqueOrThrow({ where: { id } })).orderStatus;

  async function assertStatusConflict(order, input) {
    const readState = () => db.order.findUniqueOrThrow({
      where: { id: order.id },
      select: {
        orderStatus: true,
        payment: { select: { paymentStatus: true } },
        auditEvents: { select: { id: true }, orderBy: { id: "asc" } },
      },
    });
    const before = await readState();
    assert.equal((await json(await changeStatus(order, input), 409)).error.code, "CONFLICT");
    assert.deepEqual(await readState(), before);
  }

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
    const order = await makeOrder("VERIFICACION", "under_review", "pending", new Date(Date.now() + 60_000));
    const expected = { publicId: order.publicId, orderStatus: "pending", paymentStatus: "verified" };
    await assertStatusConflict(order, { orderStatus: "scheduled" });
    assert.deepEqual(await json(await changePayment(order, { ...verify("  ABONO-1  "), adminId: secondAdmin.id }), 200), expected);
    assert.equal(await statusOf(order), "pending");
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

    const scheduled = { ...expected, orderStatus: "scheduled" };
    assert.deepEqual(await json(await changeStatus(order, { orderStatus: "scheduled" }), 200), scheduled);
    const events = await adminEvents(order);
    assert.equal(events.length, 2);
    const schedulingEvent = events.find(({ entityType }) => entityType === "order");
    assert.equal(schedulingEvent.eventType, "order_status_changed");
    assert.equal(schedulingEvent.fromStatus, "pending");
    assert.equal(schedulingEvent.toStatus, "scheduled");
    assert.equal(schedulingEvent.adminId, admin.id);
    await assertStatusConflict(order, { orderStatus: "scheduled" });
    assert.deepEqual(await json(await changePayment(order, verify("ABONO-1"), secondAdmin), 200), scheduled);
    await json(await changePayment(order, verify("OTRO-ABONO")), 409);
    assert.deepEqual(await paymentOf(order), payment);
    assert.equal(await statusOf(order), "scheduled");
    assert.deepEqual(await adminEvents(order), events);

    const other = await makeOrder("REFERENCIA-DUPLICADA");
    const { error } = await json(await changePayment(other, verify("ABONO-1")), 409);
    assert.match(error.message, /referencia bancaria/);
    assert.equal((await paymentOf(other)).paymentStatus, "under_review");
    assert.deepEqual(await adminEvents(other), []);
  });

  for (const [label, description, offset] of [
    ["PASADO", "anterior al reloj del servidor", -1],
    ["IGUAL", "exactamente igual al reloj del servidor", 0],
  ]) {
    await t.test(`rechaza programar con requestedFor ${description} y pago verificado`, async (t) => {
      const now = Date.now();
      t.mock.timers.enable({ apis: ["Date"], now });
      const requestedFor = new Date(now + offset);
      const order = await makeOrder(label, "under_review", "pending", requestedFor);
      assert.deepEqual(order.requestedFor, requestedFor);
      assert.deepEqual(await json(await changePayment(order, verify()), 200), {
        publicId: order.publicId, orderStatus: "pending", paymentStatus: "verified",
      });
      await assertStatusConflict(order, { orderStatus: "scheduled" });
    });
  }

  await t.test("rechaza iniciar preparación cuando el pago está en under_review", async () => {
    const order = await makeOrder("PREPARACION-IMPAGA", "under_review", "pending", new Date(Date.now() + 60_000));
    assert.equal(await statusOf(order), "pending");
    assert.equal((await paymentOf(order)).paymentStatus, "under_review");
    await assertStatusConflict(order, { orderStatus: "preparing" });
  });

  await t.test("coordina la entrega sin despachar ni revelar la nota al cliente", async () => {
    const order = await makeOrder("ENTREGA-COORDINADA", "under_review", "ready");
    await json(await changePayment(order, verify()), 200);
    const update = (input) => patch(api, order.id, "delivery", admin.cookie, input);
    const originalPayment = await paymentOf(order);
    const validation = await json(await update({ method: "taxi", coordinationNotes: "a".repeat(501) }), 422);
    assert.deepEqual(validation.error.details.map(({ field }) => field), ["method", "coordinationNotes"]);
    assert.equal(await db.delivery.findUnique({ where: { orderId: order.id } }), null);

    const external = { publicId: order.publicId, method: "external", coordinationNotes: "Coordinar costo aparte" };
    assert.deepEqual(await json(await update({ method: "external", coordinationNotes: " Coordinar costo aparte " }), 200), external);
    assert.equal(await statusOf(order), "ready");
    assert.deepEqual(await paymentOf(order), originalPayment);

    const walking = { ...external, method: "walking" };
    assert.deepEqual(await json(await update({ method: "walking" }), 200), walking);
    assert.deepEqual(await json(await update({ method: "walking" }), 200), walking);
    const { orders } = await queue("orderStatus=ready");
    const { publicId, ...delivery } = walking;
    assert.deepEqual(orders.find((row) => row.publicId === publicId).delivery, delivery);
    assert.deepEqual(await json(await api(`/orders/track/${order.token}`), 200), {
      publicId, orderStatus: "ready", paymentStatus: "verified", foodTotalMinor,
    });

    assert.deepEqual(await json(await update({ method: "walking", coordinationNotes: null }), 200), {
      ...walking, coordinationNotes: null,
    });
    const events = (await adminEvents(order)).filter(({ entityType }) => entityType === "delivery");
    assert.equal(events.length, 3);
    for (const event of events) {
      assert.equal(event.eventType, "delivery_coordination_updated");
      assert.equal(event.adminId, admin.id);
      assert.deepEqual(Object.keys(event.details).sort(), ["method", "previousMethod"]);
    }

    assert.equal((await json(await changeStatus(order, { orderStatus: "on_the_way" }), 200)).orderStatus, "on_the_way");
    await json(await update({ method: "external" }), 409);
    assert.equal((await db.delivery.findUniqueOrThrow({ where: { orderId: order.id } })).method, "walking");
    const missing = await patch(api, randomUUID(), "delivery", admin.cookie, { method: "walking" });
    await json(missing, 404);
  });

  await t.test("rechaza despachar un pedido listo con pago verificado y sin método de entrega", async () => {
    const order = await makeOrder("DESPACHO-SIN-ENTREGA");
    await json(await changePayment(order, verify()), 200);
    await json(await changeStatus(order, { orderStatus: "preparing" }), 200);
    assert.deepEqual(await json(await changeStatus(order, { orderStatus: "ready" }), 200), {
      publicId: order.publicId, orderStatus: "ready", paymentStatus: "verified",
    });
    const delivery = () => db.delivery.findUnique({ where: { orderId: order.id } });
    assert.equal(await delivery(), null);
    await assertStatusConflict(order, { orderStatus: "on_the_way" });
    assert.equal(await delivery(), null);
  });

  await t.test("preparar con pago verificado es manual antes y después de requestedFor", async (t) => {
    const now = Date.now();
    t.mock.timers.enable({ apis: ["Date"], now });
    for (const [label, offset, schedule, prepareAfterRequestedFor] of [
      ["PASADO-DIRECTO", -1, false],
      ["FUTURO-DIRECTO", 60_000, false],
      ["PROGRAMADO-ANTES", 60_000, true],
      ["PROGRAMADO-DESPUES", 60_000, true, true],
    ]) {
      t.mock.timers.setTime(now);
      const order = await makeOrder(label, "under_review", "pending", new Date(now + offset));
      const expected = { publicId: order.publicId, orderStatus: "pending", paymentStatus: "verified" };
      assert.deepEqual(await json(await changePayment(order, verify()), 200), expected);

      if (schedule) {
        assert.deepEqual(await json(await changeStatus(order, { orderStatus: "scheduled" }), 200), {
          ...expected, orderStatus: "scheduled",
        });
      }
      if (prepareAfterRequestedFor) t.mock.timers.setTime(now + offset + 1);
      assert.equal(await statusOf(order), schedule ? "scheduled" : "pending");
      assert.deepEqual(await json(await changeStatus(order, { orderStatus: "preparing" }), 200), {
        ...expected, orderStatus: "preparing",
      });
    }
  });

  await t.test("avanza un paso a la vez y despacha solo con una entrega persistida", async () => {
    const order = await makeOrder("COCINA-ENTREGA");
    const tracking = `/orders/track/${order.token}`;
    await assertStatusConflict(order, { orderStatus: "preparing" });
    assert.deepEqual(await json(await changePayment(order, verify()), 200), {
      publicId: order.publicId, orderStatus: "pending", paymentStatus: "verified",
    });
    const startedAt = Date.now();
    const advance = async (orderStatus, input = {}) => {
      assert.deepEqual(await json(await changeStatus(order, { orderStatus, ...input }, secondAdmin), 200), {
        publicId: order.publicId, orderStatus, paymentStatus: "verified",
      });
      assert.equal(await statusOf(order), orderStatus);
    };

    await advance("preparing", { adminId: admin.id });
    await assertStatusConflict(order, { orderStatus: "preparing" });
    await assertStatusConflict(order, { orderStatus: "on_the_way" });
    await advance("ready");
    for (const field of ["method", "deliveryMethod"]) {
      const { error } = await json(await changeStatus(order, { orderStatus: "on_the_way", [field]: "external" }), 422);
      assert.equal(error.code, "VALIDATION_ERROR");
      assert.deepEqual(error.details.map((detail) => detail.field), [field]);
    }
    const delivery = () => db.delivery.findUnique({ where: { orderId: order.id } });
    assert.equal(await statusOf(order), "ready");
    assert.equal(await delivery(), null);
    await assertStatusConflict(order, { orderStatus: "on_the_way" });
    assert.deepEqual(await json(await patch(api, order.id, "delivery", admin.cookie, { method: "walking" }), 200), {
      publicId: order.publicId, method: "walking", coordinationNotes: null,
    });
    const walking = await delivery();
    assert.equal(walking.method, "walking");
    assert.deepEqual(await json(await api(tracking), 200), {
      publicId: order.publicId, orderStatus: "ready", paymentStatus: "verified", foodTotalMinor,
    });
    await assertStatusConflict(order, { orderStatus: "delivered" });
    assert.equal((await json(await patch(api, order.id, "status", admin.cookie, { orderStatus: "on_the_way" },
      "http://localhost:5174"), 403)).error.code, "ADMIN_ORIGIN_FORBIDDEN");
    assert.equal(await statusOf(order), "ready");
    await advance("on_the_way");
    assert.deepEqual(await delivery(), walking);
    await advance("delivered");
    assert.deepEqual(await json(await api(tracking), 200), {
      publicId: order.publicId, orderStatus: "delivered", paymentStatus: "verified", foodTotalMinor,
    });
    assert.equal((await paymentOf(order)).paymentStatus, "verified");
    await assertStatusConflict(order, { orderStatus: "delivered" });
    await assertStatusConflict(order, { orderStatus: "preparing" });
    await assertStatusConflict(order, cancel);

    const transitions = [
      ["pending", "preparing"], ["preparing", "ready"], ["ready", "on_the_way"], ["on_the_way", "delivered"],
    ];
    const events = (await adminEvents(order)).filter(({ entityType }) => entityType === "order");
    assert.equal(events.length, transitions.length);
    for (const [fromStatus, toStatus] of transitions) {
      const event = events.find((row) => row.toStatus === toStatus);
      assert.equal(event.eventType, "order_status_changed");
      assert.equal(event.fromStatus, fromStatus);
      assert.equal(event.adminId, secondAdmin.id);
      assert.ok(startedAt <= event.occurredAt.getTime() && event.occurredAt.getTime() <= Date.now());
    }

    const external = await makeOrder("ENTREGA-EXTERNA", "under_review", "ready");
    await json(await changePayment(external, verify()), 200);
    await db.delivery.create({ data: { orderId: external.id, method: "external" } });
    assert.equal((await json(await changeStatus(external, { orderStatus: "on_the_way" }), 200)).orderStatus, "on_the_way");
  });

  await t.test("un fallo de PostgreSQL al guardar el evento revierte el cambio de estado", async () => {
    const order = await makeOrder("AUDITORIA-REVERTIDA");
    await json(await changePayment(order, verify()), 200);
    const before = await adminEvents(order);
    const payment = await paymentOf(order);
    failAuditFor = order.id;
    try {
      assert.equal((await json(await changeStatus(order, { orderStatus: "preparing" }), 500)).error.code, "INTERNAL_ERROR");
    } finally {
      failAuditFor = undefined;
    }
    assert.equal(await statusOf(order), "pending");
    assert.deepEqual(await paymentOf(order), payment);
    assert.deepEqual(await adminEvents(order), before);
    await json(await changeStatus(order, { orderStatus: "preparing" }), 200);
  });

  await t.test("dos avances concurrentes al mismo estado generan un solo evento", async () => {
    const order = await makeOrder("AVANCE-CONCURRENTE");
    await json(await changePayment(order, verify()), 200);
    const preparing = { orderStatus: "preparing" };
    const response = await overlap(order, () => changeStatus(order, preparing, secondAdmin), async () => {
      await json(await changeStatus(order, preparing), 200);
    });
    await json(response, 409);
    assert.equal(await statusOf(order), "preparing");
    const events = (await adminEvents(order)).filter(({ entityType }) => entityType === "order");
    assert.equal(events.length, 1);
    assert.equal(events[0].adminId, admin.id);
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
    await assertStatusConflict(order, { orderStatus: "preparing" });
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
