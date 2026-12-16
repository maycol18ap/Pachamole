import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { createSupabasePaymentStorage } from "../../src/modules/orders/payment-storage.js";

const key = "sb_secret_synthetic_fixture";
const bucket = "pagos-privados";
const prefix = "/storage/v1";

export async function startPaymentStorageFixture(t) {
  const objects = new Map();
  const faults = {};
  const app = express();
  app.use(prefix, (req, res, next) => {
    if (req.get("apikey") !== key) return res.sendStatus(401);
    if (faults.unavailable) return res.sendStatus(503);
    return next();
  });
  app.get(`${prefix}/bucket/${bucket}`, (_req, res) => res.json({ id: bucket, public: faults.public ?? false }));
  app.get(`${prefix}/object/authenticated/${bucket}/*path`, (req, res) => {
    const path = req.params.path.join("/");
    const file = objects.get(path);
    if (!file) return res.status(400).json({ statusCode: "404", error: "not_found", message: "Object not found" });
    return res.type(file.contentType).send(file.bytes);
  });
  app.post(`${prefix}/object/${bucket}/*path`, express.raw({ type: ["image/png", "image/jpeg"], limit: "5mb" }), (req, res) => {
    const path = req.params.path.join("/");
    assert.match(path, /^comprobantes\/[a-f0-9-]{36}$/);
    assert.equal(req.get("x-upsert"), "false");
    if (faults.quota) return res.status(507).json({ code: "QuotaExceeded" });
    if (objects.has(path)) return res.status(400).json({ statusCode: "409", error: "Duplicate" });
    objects.set(path, { bytes: req.body, contentType: req.get("Content-Type") });
    return res.json({ Key: `${bucket}/${path}` });
  });
  app.delete(`${prefix}/object/${bucket}`, express.json(), (req, res) => {
    if (faults.remove) return res.sendStatus(503);
    const deleted = req.body.prefixes.filter((path) => objects.delete(path));
    return res.json(deleted.map((name) => ({ name })));
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    objects, faults, origin,
    connect: (secret = key) => createSupabasePaymentStorage({ origin, key: secret }),
  };
}
