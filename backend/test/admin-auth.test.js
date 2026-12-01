import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";
import { createApp } from "../src/app.js";
import { hashAdminPassword, verifyAdminPassword } from "../src/modules/admin/admin-credentials.js";
import { recordAdminActivity } from "../src/modules/admin/admin-session.js";

const localOrigin = "http://localhost:5173";
const secureOrigin = "https://panel.example.test";
const hour = 60 * 60 * 1000;
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

async function adminApi(t, db, origin) {
  const protectedRoutes = Router();
  protectedRoutes.get("/probe", (req, res) => res.json({ adminId: req.adminSession.adminId }));
  protectedRoutes.post("/probe/activity", async (req, res) => {
    await recordAdminActivity(db, req.adminSession);
    res.status(204).end();
  });
  const server = createApp(undefined, db, { origin, protectedRoutes }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}/api/admin${path}`, options);
}

function post(api, path, headers, body) {
  return api(path, {
    method: "POST",
    headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function login(api, username, password, origin) {
  return post(api, "/login", { Origin: origin }, { username, password });
}

async function assertError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Set-Cookie"), null);
  const body = await response.json();
  assert.equal(body.error.code, code);
  return body;
}

async function sessionCookie(response, secure) {
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: true });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const [cookie, ...attributes] = response.headers.get("Set-Cookie").split("; ");
  assert.match(cookie, /^pachamole_admin_session=[\w-]{43}$/);
  assert.ok(attributes.includes("Max-Age=43200"));
  assert.ok(attributes.includes("HttpOnly"));
  assert.ok(attributes.includes("SameSite=Lax"));
  assert.ok(attributes.includes("Path=/api/admin"));
  assert.equal(attributes.includes("Secure"), secure);
  assert.ok(attributes.every((value) => !value.startsWith("Domain=")));
  return cookie;
}

test("Argon2id usa un salt individual y distingue contraseñas", async () => {
  const password = randomBytes(24).toString("base64url");
  const [first, second] = await Promise.all([hashAdminPassword(password), hashAdminPassword(password)]);
  assert.match(first, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.notEqual(first.split("$")[4], second.split("$")[4]);
  assert.ok(await verifyAdminPassword(first, password));
  assert.equal(await verifyAdminPassword(first, password + "."), false);
});

test("la guarda rechaza anónimos y el origen se comprueba antes del cuerpo y de PostgreSQL", async (t) => {
  const api = await adminApi(t, {}, localOrigin);
  await assertError(await api("/probe"), 401, "ADMIN_SESSION_REQUIRED");
  await assertError(await api("/probe", {
    headers: { Cookie: "pachamole_admin_session=invalida" },
  }), 401, "ADMIN_SESSION_REQUIRED");
  for (const origin of [undefined, "null", "http://localhost:5174", "http://localhost:5173/"]) {
    const headers = origin === undefined ? {} : { Origin: origin };
    await assertError(await api("/login", {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{",
    }), 403, "ADMIN_ORIGIN_FORBIDDEN");
    await assertError(await post(api, "/logout", headers), 403, "ADMIN_ORIGIN_FORBIDDEN");
    await assertError(await post(api, "/probe/activity", headers), 403, "ADMIN_ORIGIN_FORBIDDEN");
  }
  await assertError(await post(api, "/logout", { Origin: localOrigin }), 401, "ADMIN_SESSION_REQUIRED");
  const preflight = await api("/login", {
    method: "OPTIONS",
    headers: { Origin: localOrigin, "Access-Control-Request-Method": "POST" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), localOrigin);
  assert.equal(preflight.headers.get("Access-Control-Allow-Credentials"), "true");

  const unconfigured = await adminApi(t, {}, undefined);
  await assertError(await login(unconfigured, "admin", "cualquiera", localOrigin), 403, "ADMIN_ORIGIN_FORBIDDEN");
  assert.throws(() => createApp(undefined, {}, { origin: "https://panel.example.test/" }), /ADMIN_ORIGIN/);
});

const databaseUrl = process.env.PACHAMOLE_ADMIN_TEST_DATABASE_URL;
test("autenticación HTTP, sesiones y límites compartidos en PostgreSQL", {
  skip: !databaseUrl && "Define PACHAMOLE_ADMIN_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const databaseName = getLocalDatabaseName(databaseUrl, "test");
  assert.match(databaseName ?? "", /^pachamole_test_admin(?:_[a-z0-9]+)*$/);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const secondDb = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => Promise.all([db.$disconnect(), secondDb.$disconnect()]));
  await assertLocalDatabase(db, databaseName);

  const api = await adminApi(t, db, localOrigin);
  const secureApi = await adminApi(t, secondDb, secureOrigin);
  const password = randomBytes(24).toString("base64url");
  const username = `admin-${randomUUID()}`;
  const inactive = `inactivo-${randomUUID()}`;
  const [activeAdmin] = await Promise.all([
    db.admin.create({ data: { username, passwordHash: await hashAdminPassword(password), active: true } }),
    db.admin.create({ data: { username: inactive, passwordHash: await hashAdminPassword(password), active: false } }),
  ]);
  const ipKey = sha256("login-ip:127.0.0.1");
  const expireCounter = (key) => db.adminAuthRateLimit.update({
    where: { key }, data: { expiresAt: new Date(Date.now() - 1000) },
  });

  await t.test("valida tamaños y tipos y devuelve el mismo 401 para las tres credenciales rechazadas", async () => {
    const origin = { Origin: localOrigin };
    for (const body of [[], { username: [], password }, { username, password: [] },
      { username: "a".repeat(129), password }, { username, password: "é".repeat(513) }]) {
      await assertError(await post(api, "/login", origin, body), 422, "VALIDATION_ERROR");
    }
    await assertError(await api("/login", {
      method: "POST", headers: { ...origin, "Content-Type": "application/json" }, body: "{",
    }), 400, "INVALID_JSON");
    const wrong = await assertError(await login(api, username, password + ".", localOrigin), 401, "ADMIN_LOGIN_FAILED");
    const missing = await assertError(await login(api, `faltante-${randomUUID()}`, password, localOrigin), 401, "ADMIN_LOGIN_FAILED");
    const disabled = await assertError(await login(api, inactive, password, localOrigin), 401, "ADMIN_LOGIN_FAILED");
    assert.deepEqual(missing, wrong);
    assert.deepEqual(disabled, wrong);
    assert.equal(await db.adminSession.count({ where: { adminId: activeAdmin.id } }), 0);
  });

  await t.test("cookies distintas, actividad explícita y ambos vencimientos", async () => {
    const unknownCookie = `pachamole_admin_session=${randomBytes(32).toString("base64url")}`;
    await assertError(await api("/probe", { headers: { Cookie: unknownCookie } }), 401, "ADMIN_SESSION_REQUIRED");
    const local = await sessionCookie(await login(api, `  ${username.toUpperCase()}  `, password, localOrigin), false);
    const secure = await sessionCookie(await login(secureApi, username, password, secureOrigin), true);
    assert.notEqual(local, secure);
    const tokenHash = sha256(local.split("=")[1]);
    const session = () => db.adminSession.findUniqueOrThrow({ where: { tokenHash } });
    const setTimes = (data) => db.adminSession.update({ where: { tokenHash }, data });
    const initial = await session();
    assert.equal(initial.adminId, activeAdmin.id);
    assert.equal(initial.expiresAt - initial.lastActivityAt, 12 * hour);
    assert.ok(await db.adminSession.findUnique({ where: { tokenHash: sha256(secure.split("=")[1]) } }));

    const probe = () => api("/probe", { headers: { Cookie: local } });
    const activity = () => post(api, "/probe/activity", { Origin: localOrigin, Cookie: local });
    const priorActivity = new Date(Date.now() - 55 * 60 * 1000);
    await setTimes({ lastActivityAt: priorActivity });
    const firstProbe = await probe();
    assert.equal(firstProbe.status, 200);
    assert.deepEqual(await firstProbe.json(), { adminId: activeAdmin.id });
    assert.equal((await session()).lastActivityAt.getTime(), priorActivity.getTime());
    assert.equal((await activity()).status, 204);
    const refreshed = await session();
    assert.ok(refreshed.lastActivityAt > priorActivity);
    assert.equal(refreshed.expiresAt.getTime(), initial.expiresAt.getTime());

    await db.admin.update({ where: { id: activeAdmin.id }, data: { active: false } });
    await assertError(await probe(), 401, "ADMIN_SESSION_REQUIRED");
    await db.admin.update({ where: { id: activeAdmin.id }, data: { active: true } });
    await setTimes({ lastActivityAt: new Date(Date.now() - hour - 1000) });
    await assertError(await probe(), 401, "ADMIN_SESSION_REQUIRED");
    await assertError(await activity(), 401, "ADMIN_SESSION_REQUIRED");
    assert.equal((await recordAdminActivity(db, { tokenHash })).count, 0);
    await setTimes({ expiresAt: new Date(Date.now() - 1000), lastActivityAt: new Date(Date.now() - 2000) });
    await assertError(await probe(), 401, "ADMIN_SESSION_REQUIRED");
    assert.equal((await recordAdminActivity(db, { tokenHash })).count, 0);

    const other = await secureApi("/probe", { headers: { Cookie: secure } });
    assert.equal(other.status, 200);
  });

  await t.test("logout exige origen y sesión, limita por sesión y revoca la cookie", async () => {
    const cookie = await sessionCookie(await login(secureApi, username, password, secureOrigin), true);
    const tokenHash = sha256(cookie.split("=")[1]);
    const logout = (origin) => post(secureApi, "/logout", { Origin: origin, Cookie: cookie });
    await assertError(await logout(localOrigin), 403, "ADMIN_ORIGIN_FORBIDDEN");
    const key = sha256(`logout-session:${tokenHash}`);
    // Simula una sesión cuyo cupo ya consumieron solicitudes autenticadas concurrentes.
    await db.adminAuthRateLimit.create({ data: { key, count: 20, expiresAt: new Date(Date.now() + 60_000) } });
    const limited = await logout(secureOrigin);
    await assertError(limited, 429, "RATE_LIMITED");
    assert.ok(Number(limited.headers.get("Retry-After")) > 0);
    assert.equal((await db.adminSession.findUniqueOrThrow({ where: { tokenHash } })).revokedAt, null);

    await expireCounter(key);
    const loggedOut = await logout(secureOrigin);
    assert.equal(loggedOut.status, 204);
    assert.equal(await loggedOut.text(), "");
    assert.equal(loggedOut.headers.get("Cache-Control"), "no-store");
    const cleared = loggedOut.headers.get("Set-Cookie");
    assert.match(cleared, /^pachamole_admin_session=;/);
    for (const attribute of ["Path=/api/admin", "HttpOnly", "Secure", "SameSite=Lax", "Expires=Thu, 01 Jan 1970"]) {
      assert.ok(cleared.includes(attribute));
    }
    assert.ok(!cleared.includes("Domain="));
    assert.ok((await db.adminSession.findUniqueOrThrow({ where: { tokenHash } })).revokedAt);
    await assertError(await secureApi("/probe", { headers: { Cookie: cookie } }), 401, "ADMIN_SESSION_REQUIRED");
    await assertError(await logout(secureOrigin), 401, "ADMIN_SESSION_REQUIRED");
  });

  await t.test("dos instancias respetan el límite atómico por cuenta normalizada", async () => {
    const account = `paralelo-${randomUUID()}`;
    const attempts = await Promise.all(Array.from({ length: 10 }, (_, index) =>
      index % 2 === 0 ? login(api, account, password, localOrigin) :
        login(secureApi, ` ${account.toUpperCase()} `, password, secureOrigin),
    ));
    assert.deepEqual(attempts.map((response) => response.status).sort(),
      [401, 401, 401, 401, 401, 429, 429, 429, 429, 429]);
    for (const response of attempts.filter((value) => value.status === 429)) {
      await assertError(response, 429, "RATE_LIMITED");
      const retryAfter = Number(response.headers.get("Retry-After"));
      assert.ok(retryAfter > 0 && retryAfter <= 900);
    }
    await expireCounter(sha256(`login-account:${account}`));
    await assertError(await login(api, account, password, localOrigin), 401, "ADMIN_LOGIN_FAILED");
  });

  await t.test("el límite por IP usa el socket y expira sin esperas", async () => {
    await expireCounter(ipKey);
    for (let attempt = 1; attempt <= 31; attempt++) {
      const response = await post(api, "/login", {
        Origin: localOrigin, "X-Forwarded-For": `192.0.2.${attempt}`, Forwarded: `for=192.0.2.${attempt}`,
      }, {});
      if (attempt <= 30) {
        await assertError(response, 422, "VALIDATION_ERROR");
      } else {
        await assertError(response, 429, "RATE_LIMITED");
        assert.ok(Number(response.headers.get("Retry-After")) > 0);
      }
    }
    await expireCounter(ipKey);
    await assertError(await post(api, "/login", { Origin: localOrigin }, {}), 422, "VALIDATION_ERROR");
  });
});
