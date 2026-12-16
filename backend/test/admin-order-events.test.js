import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { sha256 } from "../src/modules/orders/orders.service.js";

function nextSaturday() {
  const date = new Date();
  date.setUTCHours(16, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + 1);
  while (date.getUTCDay() !== 6) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString();
}

test("el canal autentica, avisa solo por pedidos nuevos y se cierra al revocar la sesión", { timeout: 22_000 }, async () => {
  const token = randomBytes(32).toString("base64url");
  const productId = randomUUID();
  const committed = new Map();
  let adminActive = true;
  const db = {
    adminSession: {
      async findUnique({ where }) {
        if (!adminActive || where.tokenHash !== sha256(token)) return null;
        return { adminId: randomUUID(), expiresAt: new Date(Date.now() + 60_000), lastActivityAt: new Date() };
      },
    },
    async $transaction(run) {
      let created;
      const result = await run({
        orderIdempotency: { findUnique: async ({ where }) => committed.get(where.keyHash) },
        university: { findUnique: async () => ({ id: randomUUID() }) },
        product: {
          findMany: async ({ where }) => where.id.in.includes(productId)
            ? [{ id: productId, name: "Producto de prueba", priceMinor: 1400 }] : [],
        },
        order: {
          count: async () => 0,
          create: async ({ data }) => { created = data.idempotency.create; },
        },
      });
      if (created) committed.set(created.keyHash, created);
      return result;
    },
  };

  const server = createApp(undefined, db).listen(0, "127.0.0.1");
  const controller = new AbortController();
  try {
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const subscribe = (headers) => fetch(`${base}/admin/orders/events`, { headers, signal: controller.signal });
    const unauthorized = await subscribe();
    assert.equal(unauthorized.status, 401);
    await unauthorized.json();

    const stream = await subscribe({ Cookie: `pachamole_admin_session=${token}` });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get("Content-Type"), /^text\/event-stream/);
    assert.equal(stream.headers.get("Cache-Control"), "no-store, no-transform");
    const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    async function frame() {
      while (!buffer.includes("\n\n")) {
        const chunk = await reader.read();
        assert.equal(chunk.done, false);
        buffer += chunk.value;
      }
      const end = buffer.indexOf("\n\n");
      const value = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      return value;
    }
    assert.equal(await frame(), "retry: 5000");

    const key = randomUUID();
    const order = {
      customer: { name: "Cliente ficticio", phone: "70000000" },
      universityId: "udi",
      deliveryReference: "Entrada de prueba",
      requestedFor: nextSaturday(),
      items: [{ productId, quantity: 1 }],
    };
    const post = (body, idempotencyKey) => fetch(`${base}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const first = await post(order, key);
    assert.equal(first.status, 201);
    const created = await first.json();
    assert.equal(await frame(), "event: orders-changed\ndata: {}");
    assert.equal(committed.size, 1);

    const replay = await post(order, key);
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), created);
    const unavailable = await post({ ...order, items: [{ productId: randomUUID(), quantity: 1 }] }, randomUUID());
    assert.equal(unavailable.status, 409);
    await unavailable.json();
    adminActive = false;
    assert.equal(await frame(), "event: session-ended\ndata: {}");
    assert.equal((await reader.read()).done, true);
    assert.equal(committed.size, 1);
  } finally {
    controller.abort();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
