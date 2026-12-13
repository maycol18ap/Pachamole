import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { PrismaClient } from "@prisma/client";
import { assertLocalDatabase, getLocalDatabaseName } from "../prisma/local-database.js";

const profiles = {
  a1: { history: 100, users: 1 },
  a5: { history: 100, users: 5 },
  b: { history: 1000, users: 10 },
  c: { history: 10_000, users: 25 },
};
const catalogRequests = 250;
const orderRequests = 25;
const batchSize = 500;
const dayMs = 86_400_000;
const historicalSlotMs = 30 * 60_000;
const customer = { name: "Cliente ficticio", phone: "00000000" };

async function seed(db, history) {
  const existing = await db.$transaction([
    db.order.count(), db.category.count(), db.university.count(), db.admin.count(),
  ]);
  if (existing.some(Boolean)) throw new Error("La base local de carga debe estar vacía.");

  const universities = await db.university.createManyAndReturn({ data: [
    { slug: "udi", name: "UDI" },
    { slug: "univalle", name: "Univalle" },
    { slug: "ucebol", name: "UCEBOL" },
  ], select: { id: true, slug: true } });
  universities.sort((left, right) => left.slug.localeCompare(right.slug));
  const category = await db.category.create({
    data: {
      slug: "carga-ficticia", name: "Catálogo de prueba",
      products: { create: Array.from({ length: 12 }, (_, index) => ({
        name: `Producto de prueba ${index + 1}`, priceMinor: 800 + index * 100, active: true, available: true,
      })) },
    },
    select: { products: { select: { id: true, name: true, priceMinor: true }, orderBy: { name: "asc" } } },
  });
  const { products } = category;

  const endOfHistory = new Date();
  endOfHistory.setUTCHours(0, 0, 0, 0);
  const start = endOfHistory.getTime() - history * historicalSlotMs;
  for (let offset = 0; offset < history; offset += batchSize) {
    const entries = Array.from({ length: Math.min(batchSize, history - offset) }, (_, index) => {
      const number = offset + index;
      const product = products[number % products.length];
      const id = randomUUID();
      const requestedFor = new Date(start + number * historicalSlotMs);
      return {
        order: {
          id, publicId: `PM-CARGA-${number + 1}`, trackingTokenHash: randomBytes(32).toString("hex"),
          universityId: universities[number % universities.length].id,
          customerName: customer.name, customerPhone: customer.phone, deliveryReference: "Referencia ficticia",
          createdAt: new Date(requestedFor.getTime() - dayMs), requestedFor, foodTotalMinor: product.priceMinor,
        },
        item: {
          orderId: id, productId: product.id, productNameSnapshot: product.name,
          quantity: 1, unitPriceMinor: product.priceMinor, lineTotalMinor: product.priceMinor,
        },
      };
    });
    await db.$transaction([
      db.order.createMany({ data: entries.map(({ order }) => order) }),
      db.orderItem.createMany({ data: entries.map(({ item }) => item) }),
      db.payment.createMany({ data: entries.map(({ order }) => ({ orderId: order.id })) }),
    ]);
  }
  return { products, universities };
}

async function measure(base, path, requests, users, expectedStatus, requestOptions = () => undefined) {
  const samples = [];
  const outcomes = {};
  let next = 0;
  const start = performance.now();
  await Promise.all(Array.from({ length: users }, async () => {
    while (next < requests) {
      const number = next++;
      const began = performance.now();
      let outcome = "transport_error";
      try {
        const response = await fetch(base + path, {
          ...requestOptions(number), signal: AbortSignal.timeout(20_000), redirect: "error",
        });
        await response.arrayBuffer();
        outcome = String(response.status);
      } catch {
        // Se conserva el fallo de transporte sin imprimir datos de la solicitud.
      }
      samples.push(performance.now() - began);
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    }
  }));
  const seconds = (performance.now() - start) / 1000;
  samples.sort((left, right) => left - right);
  const round = (value) => Number(value.toFixed(2));
  const percentile = (fraction) => round(samples[Math.ceil(fraction * samples.length) - 1]);
  const serverErrors = Object.entries(outcomes)
    .filter(([status]) => /^5\d\d$/.test(status))
    .reduce((total, [, count]) => total + count, 0);
  return {
    requests, outcomes,
    p50Ms: percentile(0.50), p95Ms: percentile(0.95), p99Ms: percentile(0.99),
    requestsPerSecond: round(requests / seconds),
    errorRatePct: round(100 * (requests - (outcomes[expectedStatus] ?? 0)) / requests),
    serverErrorRatePct: round(100 * serverErrors / requests),
  };
}

async function getFreeSlots(base) {
  const slots = [];
  for (const daysAhead of [2, 3, 4]) {
    const date = new Date(Date.now() + daysAhead * dayMs).toISOString().slice(0, 10);
    const response = await fetch(`${base}/api/slots?date=${date}`, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error("Falló la consulta de franjas de preparación.");
    slots.push(...(await response.json()).slots.map(({ requestedFor }) => requestedFor));
    if (slots.length >= orderRequests) return slots;
  }
  throw new Error("El horario configurado debe ofrecer 25 franjas distintas para la prueba.");
}

async function main() {
  const name = process.argv[2];
  if (!Object.hasOwn(profiles, name)) throw new Error("Indica un perfil de carga: a1, a5, b o c.");
  const url = process.env.PACHAMOLE_LOAD_DATABASE_URL;
  const databaseName = getLocalDatabaseName(url, process.env.NODE_ENV);
  if (!/^pachamole_test_load(?:_[a-z0-9]+)*$/.test(databaseName ?? "")) {
    throw new Error("Configura una base PostgreSQL local descartable pachamole_test_load con esquema pachamole.");
  }

  const { users, history } = profiles[name];
  const db = new PrismaClient({ datasourceUrl: url });
  let server;
  try {
    await assertLocalDatabase(db, databaseName);
    const { products, universities } = await seed(db, history);
    const { createApp } = await import("../src/app.js");
    server = createApp(undefined, db, undefined, null).listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}`;

    const warm = await fetch(base + "/api/products", { signal: AbortSignal.timeout(20_000) });
    if (!warm.ok || (await warm.json()).products.length !== products.length) {
      throw new Error("El catálogo de prueba no quedó disponible.");
    }
    const productsReport = await measure(base, "/api/products", catalogRequests, users, 200);
    const slots = await getFreeSlots(base);
    const ordersReport = await measure(base, "/api/orders", orderRequests, users, 201, (index) => ({
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        customer, deliveryReference: "Referencia ficticia", requestedFor: slots[index],
        universityId: universities[index % universities.length].slug,
        items: [{ productId: products[index % products.length].id, quantity: 1 }],
      }),
    }));
    const ordersAdded = await db.order.count() - history;
    console.log(JSON.stringify({ profile: name, users, history, productsReport, ordersReport, ordersAdded }, null, 2));
    if (ordersAdded !== (ordersReport.outcomes[201] ?? 0)) {
      throw new Error("Los pedidos persistidos no coinciden con las respuestas HTTP 201.");
    }
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  const message = error.code ? `Error de carga (${error.code}).` : error.message;
  console.error(message);
  process.exitCode = 1;
}
