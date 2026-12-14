import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";

const origin = "http://localhost:5173";
const publicPath = "/api/home-exam-notice";
const adminPath = "/api/admin/home-exam-notice";

async function startApi(t, db) {
  const server = createApp(undefined, db, { origin }, null).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
}

function write(api, path, body, cookie, options = {}) {
  return api(path, {
    method: options.method ?? "PATCH",
    headers: {
      Origin: options.origin ?? origin,
      "Content-Type": "application/json",
      ...(cookie && { Cookie: cookie }),
    },
    body: JSON.stringify(body),
  });
}

async function expectVisibility(response, visible) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { visible });
}

test("el aviso solo se modifica con sesión, origen permitido y un booleano", async (t) => {
  const cookie = `pachamole_admin_session=${randomBytes(32).toString("base64url")}`;
  const api = await startApi(t, {
    adminSession: { findUnique: async () => ({
      adminId: randomUUID(), lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
    }) },
    $transaction: () => assert.fail("Una solicitud rechazada no debe escribir"),
  });

  assert.equal((await api(adminPath)).status, 401);
  assert.equal((await write(api, adminPath, { visible: true })).status, 401);
  const otherOrigin = await write(api, adminPath, { visible: true }, cookie, { origin: "http://localhost:5174" });
  assert.equal(otherOrigin.status, 403);
  const noOrigin = await api(adminPath, { method: "PATCH", headers: { Cookie: cookie } });
  assert.equal(noOrigin.status, 403);
  assert.equal((await write(api, publicPath, { visible: true }, cookie)).status, 404);

  for (const body of [null, [], {}, { visible: "true" }, { visible: true, text: "Otro aviso" }]) {
    const response = await write(api, adminPath, body, cookie);
    assert.equal(response.status, 422);
  }
});

const databaseUrl = process.env.PACHAMOLE_EXAM_NOTICE_TEST_DATABASE_URL;
test("PostgreSQL inicia el aviso oculto y comparte los cambios entre instancias de Express", {
  skip: !databaseUrl && "Define PACHAMOLE_EXAM_NOTICE_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const name = getLocalDatabaseName(databaseUrl, "test");
  assert.match(name ?? "", /^pachamole_test_examenes(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const reader = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => Promise.all([db.$disconnect(), reader.$disconnect()]));
  await assertLocalDatabase(db, name);
  const adminApi = await startApi(t, db);
  const visitorApi = await startApi(t, reader);
  await expectVisibility(await visitorApi(publicPath), false);

  const username = `examenes-${randomUUID()}`;
  const password = randomBytes(24).toString("base64url");
  await db.admin.create({ data: { username, active: true, passwordHash: await hashAdminPassword(password) } });
  const login = await write(adminApi, "/api/admin/login", { username, password }, null, { method: "POST" });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("Set-Cookie").split(";")[0];
  await expectVisibility(await adminApi(adminPath, { headers: { Cookie: cookie } }), false);
  await expectVisibility(await write(adminApi, adminPath, { visible: true }, cookie), true);
  await expectVisibility(await visitorApi(publicPath), true);
  assert.equal((await write(visitorApi, adminPath, { visible: false })).status, 401);
  await expectVisibility(await visitorApi(publicPath), true);
  await expectVisibility(await write(adminApi, adminPath, { visible: false }, cookie), false);
  await expectVisibility(await visitorApi(publicPath), false);
});
