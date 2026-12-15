import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import express from "express";
import sharp from "sharp";
import { handleApiError } from "../src/middleware/api-errors.js";
import { sha256 } from "../src/modules/orders/orders.service.js";
import { createTrackingRouter } from "../src/modules/orders/tracking.routes.js";

async function setup(t, paymentQrFile) {
  const token = randomBytes(32).toString("base64url");
  const order = {
    publicId: "PM-DEMO-001", orderStatus: "pending", foodTotalMinor: 2800, payment: { paymentStatus: "pending" },
  };
  const db = { order: { findUnique: async ({ where }) => where.trackingTokenHash === sha256(token) ? order : null } };
  const app = express().use("/api", createTrackingRouter(db, express.json(), { paymentQrFile }), handleApiError);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const origin = `http://127.0.0.1:${server.address().port}/api/orders/track`;
  return {
    order,
    track: () => fetch(`${origin}/${token}`),
    getQr: (value = token) => fetch(`${origin}/${value}/payment-qr`),
  };
}

test("normaliza el JPEG del QR a PNG y exige un pedido con token y pago pendiente", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pachamole-payment-qr-"));
  const file = join(directory, "pago.png");
  t.after(async () => {
    await unlink(file);
    await rmdir(directory);
  });
  const fixture = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#000" } }).jpeg().toBuffer();
  await writeFile(file, fixture);
  const { order, track, getQr } = await setup(t, file);

  assert.equal((await (await track()).json()).paymentQrAvailable, true);
  const image = await getQr();
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("Content-Type"), "image/png");
  assert.equal(image.headers.get("Cache-Control"), "no-store");
  assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format, "png");

  for (const token of [order.publicId, "%E0%A4%A", randomBytes(32).toString("base64url")]) {
    const denied = await getQr(token);
    assert.equal(denied.status, 404);
    assert.equal(denied.headers.get("Cache-Control"), "no-store");
  }

  for (const paymentStatus of ["under_review", "verified"]) {
    order.payment.paymentStatus = paymentStatus;
    assert.equal((await (await track()).json()).paymentQrAvailable, undefined);
    assert.equal((await getQr()).status, 404);
  }
  order.payment.paymentStatus = "pending";
  order.orderStatus = "cancelled";
  assert.equal((await getQr()).status, 404);
});

test("omite el QR si la imagen no está configurada", async (t) => {
  const { track, getQr } = await setup(t, "");
  const response = await track();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).paymentQrAvailable, undefined);
  assert.equal((await getQr()).status, 404);
});
