import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
import { calculateProductionCosts, parameters, validateCostInputs } from "../../shared/production-costs.mjs";
import { createApp } from "../src/app.js";
import { hashAdminPassword } from "../src/modules/admin/admin-credentials.js";
import { exportCostVersion } from "../src/modules/costs/costs-xlsx.js";
import { prepareCostVersion } from "../src/modules/costs/costs.service.js";

function recipe() {
  const ingredient = { name: "Insumo de prueba", unit: "kg", quantity: 2, unitCost: 4, yield: 0.8,
    mode: "calculated", included: true, manualCost: null };
  return {
    name: "Plato ficticio", code: "DEMO", portions: 10,
    ingredients: [
      ingredient,
      { ...ingredient, name: "=1+2", mode: "manual", manualCost: 5 },
      { ...ingredient, name: "Excluido", included: false, mode: "manual", manualCost: 120 },
    ],
    parameters: { ...Object.fromEntries(parameters.map(([key, , value]) => [key, value])),
      invoicedPrice: 12, menuPrice: 14, finalPrice: 16 },
  };
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-10, `${actual} difiere de ${expected}`);
}

test("calcula los resultados con porciones, costos fijos y exclusiones", () => {
  const inputs = recipe();
  const costs = calculateProductionCosts(inputs);
  assert.deepEqual(costs.ingredientCosts, [10, 5, 120]);
  assert.equal(costs.rawMaterials, 15);
  close(costs.variationCost, 1.5);
  close(costs.preparation, 16.5);
  close(costs.labor, 16.5 * 0.30 / 0.35);
  close(costs.cis, 16.5 * 0.20 / 0.35);
  close(costs.totalPerPortion, 4.007142857142857);
  close(costs.variablePerPortion, 1.65);
  close(costs.priceFromVariable, 1.65 / 0.35);
  close(costs.priceFromTotal, costs.totalPerPortion / 0.85);
  close(costs.potentialPrice, costs.priceFromVariable);
  close(costs.priceWithVat, costs.potentialPrice * 1.1494);
  assert.equal(costs.invoicedPrice, 12);
  assert.equal(costs.menuPrice, 14);
  close(costs.netPrice, 10.44);
  close(costs.vatCollected, 1.82);
  close(costs.realRawMaterialPercent, 1.65 / 10.44 * 100);
  assert.equal(costs.finalPrice, 16);

  inputs.ingredients[0].quantity = 3;
  inputs.ingredients[1].unitCost = 14;
  inputs.ingredients[2].manualCost = 500;
  close(calculateProductionCosts(inputs).rawMaterials, 20);
  inputs.portions = 20;
  close(calculateProductionCosts(inputs).variablePerPortion, 1.1);
  inputs.ingredients[1].mode = "calculated";
  inputs.ingredients[1].manualCost = null;
  close(calculateProductionCosts(inputs).rawMaterials, 50);
});

test("valida denominadores, porcentajes, límites y rechaza entradas fuera del contrato", () => {
  assert.deepEqual(validateCostInputs(recipe()), []);
  for (const [field, value] of [["variableBase", 0], ["optimalTotal", 0], ["netFactor", 0],
    ["invoicedPrice", 0], ["finalPrice", -1], ["vatRatio", 13], ["vatFactor", Infinity]]) {
    const input = recipe();
    input.parameters[field] = value;
    assert.equal(validateCostInputs(input)[0].field, `parameters.${field}`);
  }
  for (const value of [0, 1.5, NaN]) {
    assert.equal(validateCostInputs({ ...recipe(), portions: value })[0].field, "portions");
  }
  for (const yieldRatio of [0, 1.01, Infinity]) {
    const input = recipe();
    input.ingredients[0].yield = yieldRatio;
    assert.equal(validateCostInputs(input)[0].field, "ingredients[0].yield");
  }
  for (const items of [[], Array.from({ length: 101 }, () => recipe().ingredients[0])]) {
    assert.equal(validateCostInputs({ ...recipe(), ingredients: items })[0].field, "ingredients");
  }
  assert.equal(validateCostInputs({ ...recipe(), results: {} })[0].field, "inputs");
});

test("exporta una sola ficha con fórmulas dinámicas, valores de la versión y texto literal", async () => {
  const inputs = recipe();
  inputs.portions = 15;
  const version = { ...prepareCostVersion(inputs), createdAt: new Date() };
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await exportCostVersion(version));
  assert.equal(workbook.worksheets.length, 1);
  const [sheet] = workbook.worksheets;
  assert.equal(sheet.getCell("E5").value, 15);
  assert.equal(sheet.getCell("F7").formula, "D7/E7*A7");
  assert.equal(sheet.getCell("F8").value, 5);
  assert.equal(sheet.getCell("C8").value, "=1+2");
  assert.equal(sheet.getCell("C8").formula, undefined);
  assert.equal(sheet.getCell("G9").value, 0);
  assert.equal(sheet.getCell("F10").formula, "SUMIF(G7:G9,1,F7:F9)");
  assert.equal(sheet.getCell("F17").formula, "F15/$E$5");
  assert.equal(sheet.getCell("F17").result, version.results.totalPerPortion);
  assert.equal(sheet.getCell("F21").result, version.results.priceWithVat);
  assert.equal(sheet.getCell("F27").value, 16);
});

const databaseUrl = process.env.PACHAMOLE_COSTS_TEST_DATABASE_URL;
test("API de costos con PostgreSQL, historial, conflictos y asociación histórica en pedidos", {
  skip: !databaseUrl && "Define PACHAMOLE_COSTS_TEST_DATABASE_URL con una base local descartable y migrada",
}, async (t) => {
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  t.after(() => db.$disconnect());
  const category = await db.category.create({ data: { slug: "cost-fixture", name: "Pruebas de costos" } });
  await db.university.create({ data: { slug: "udi", name: "UDI" } });
  const product = await db.product.create({
    data: { name: "Plato ficticio", categoryId: category.id, priceMinor: 1250, active: true, available: true },
  });
  const other = await db.product.create({
    data: { name: "Extra ficticio", categoryId: category.id, priceMinor: 400, active: true, available: true },
  });
  const username = "cost-test";
  const password = "credencial solo para prueba";
  const admin = await db.admin.create({ data: { username, passwordHash: await hashAdminPassword(password), active: true } });
  const origin = "http://localhost:5173";
  const server = createApp(undefined, db, { origin }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const request = async (path, init) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    signal: AbortSignal.timeout(7000), ...init,
  });
  const costsPath = `/admin/products/${product.id}/costs`;
  const json = { "Content-Type": "application/json", Origin: origin };
  const makeWrite = (body, headers = json) => ({ method: "PUT", headers, body: JSON.stringify(body) });
  const write = { expectedVersionId: null, inputs: recipe() };
  for (const [path, init] of [[costsPath], [costsPath, makeWrite(write)], [`${costsPath}/history`],
    [`${costsPath}/export`], [`/admin/orders/${randomUUID()}/costs`], ["/admin/products/costs"]]) {
    const anonymous = await request(path, init);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.headers.get("Cache-Control"), "no-store");
  }
  const logged = await request("/admin/login", { method: "POST", headers: json, body: JSON.stringify({ username, password }) });
  assert.equal(logged.status, 200);
  const headers = { ...json, Cookie: logged.headers.get("Set-Cookie").split(";")[0] };
  const read = async (path) => {
    const response = await request(path, { headers });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    return response.json();
  };
  const getOrderCosts = async (registered) => {
    const { id } = await db.order.findUniqueOrThrow({ where: { publicId: registered.publicId } });
    return read(`/admin/orders/${id}/costs`);
  };
  const order = {
    customer: { name: "Cliente ficticio", phone: "70000000" }, universityId: "udi", deliveryReference: "Entrada",
    requestedFor: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) + "T12:00:00-04:00",
    items: [{ productId: product.id, quantity: 3 }, { productId: other.id, quantity: 2 }],
  };
  const sendOrder = async (key, body = order) => {
    const result = await request("/orders", {
      method: "POST", headers: { ...json, "Idempotency-Key": key }, body: JSON.stringify(body),
    });
    assert.equal(result.status, 201);
    return result.json();
  };

  const legacy = await sendOrder(randomUUID());
  assert.equal((await read(costsPath)).version, null);
  const listed = await read("/admin/products/costs?limit=1");
  assert.equal(listed.nextOffset, 1);
  assert.equal(listed.products[0].currentCostVersionId, null);

  assert.equal((await request(costsPath, makeWrite(write, { ...headers, Origin: "http://localhost:5179" }))).status, 403);
  const invalid = [
    { ...write, results: {} },
    { ...write, inputs: { ...write.inputs, portions: 0 } },
    { ...write, inputs: { ...write.inputs, ingredients: [{ ...write.inputs.ingredients[0], formula: "SUM(A1)" }] } },
  ];
  for (const body of invalid) assert.equal((await request(costsPath, makeWrite(body, headers))).status, 422);
  assert.equal((await request("/admin/products/invalido/costs", { headers })).status, 404);

  const writes = await Promise.all([request(costsPath, makeWrite(write, headers)), request(costsPath, makeWrite(write, headers))]);
  assert.deepEqual(writes.map((response) => response.status).sort(), [201, 409]);
  const { version: first } = await writes.find((response) => response.status === 201).json();
  assert.deepEqual((await read(costsPath)).version, first);
  assert.equal(first.adminId, admin.id);
  assert.equal(first.adminUsername, username);

  const orderKey = randomUUID();
  const registered = await sendOrder(orderKey);
  const estimate = await getOrderCosts(registered);
  assert.equal(estimate.coverage, "partial");
  assert.deepEqual(estimate.subtotal, { variable: "4.95", total: "12.02" });
  assert.equal(estimate.items.find(({ productId }) => productId === product.id).estimate.versionId, first.id);
  assert.equal(estimate.items.find(({ productId }) => productId === other.id).estimate, null);

  const update = await request(costsPath, makeWrite({ expectedVersionId: first.id, inputs: { ...recipe(), portions: 20 } }, headers));
  assert.equal(update.status, 200);
  const { version: second } = await update.json();
  assert.equal(second.inputs.portions, 20);
  assert.equal(second.results.totalPerPortion, first.results.totalPerPortion / 2);
  assert.equal((await read(costsPath)).product.priceMinor, 1250);
  const history = await read(`${costsPath}/history`);
  assert.deepEqual(history.versions.map(({ id }) => id), [second.id, first.id]);
  assert.deepEqual((await read(`${costsPath}/history/${first.id}`)).version, first);

  const wrongProduct = await request(`/admin/products/${other.id}/costs/export?versionId=${first.id}`, { headers });
  assert.equal(wrongProduct.status, 404);
  const downloaded = await request(`${costsPath}/export?versionId=${first.id}`, { headers });
  assert.equal(downloaded.status, 200);
  assert.match(downloaded.headers.get("Content-Disposition"), /attachment/);
  assert.equal(downloaded.headers.get("Cache-Control"), "no-store");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await downloaded.arrayBuffer()));
  assert.equal(workbook.worksheets[0].getCell("E5").value, 10);
  assert.equal(workbook.worksheets[0].getCell("F17").result, first.results.totalPerPortion);

  assert.deepEqual(await sendOrder(orderKey), registered);
  assert.deepEqual(await getOrderCosts(registered), estimate);
  const oldEstimate = await getOrderCosts(legacy);
  assert.equal(oldEstimate.coverage, "none");
  assert.equal(oldEstimate.subtotal, null);
  assert.ok(oldEstimate.items.every((item) => item.estimate === null));
  const newOrder = await sendOrder(randomUUID(), { ...order, items: [order.items[0]] });
  const newEstimate = await getOrderCosts(newOrder);
  assert.equal(newEstimate.coverage, "complete");
  assert.equal(newEstimate.items[0].estimate.versionId, second.id);
  assert.deepEqual(newEstimate.subtotal, { variable: "2.48", total: "6.01" });
  assert.equal(registered.foodTotalMinor, 4550);
  const tracking = await (await request(`/orders/track/${registered.trackingToken}`)).json();
  assert.equal(Object.hasOwn(tracking, "subtotal"), false);
  assert.equal(JSON.stringify(tracking).includes(first.id), false);
});
