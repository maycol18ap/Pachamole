import { once } from "node:events";
import { createServer } from "node:http";
import { createMediaStorage } from "../../src/modules/media/supabase-media-storage.js";

export const testKey = "sb_secret_local_fixture";

export async function listen(t, server) {
  const listener = server.listen(0, "127.0.0.1");
  await once(listener, "listening");
  t.after(() => new Promise((resolve) => listener.close(resolve)));
  return `http://127.0.0.1:${listener.address().port}`;
}

export async function storageFixture(t) {
  const files = new Map();
  const downloads = [];
  let failDownload = null;
  let beforeDownload;
  let bucketsPublic = true;
  const respond = (res, status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const storageOrigin = await listen(t, createServer(async (req, res) => {
    const parts = req.url.split("/").slice(3);
    if (parts[0] === "bucket" && req.headers.apikey === testKey) {
      return respond(res, 200, { id: parts[1], public: parts[1] === "media-publica" && bucketsPublic });
    }
    if (parts[0] !== "object") return respond(res, 404, {});
    if (req.method === "POST") {
      if (req.headers.apikey !== testKey || req.headers["x-upsert"] !== "false"
        || req.headers["content-type"] !== "image/webp") return respond(res, 403, {});
      const key = parts.slice(1).join("/");
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (files.has(key)) return respond(res, 400, { statusCode: "409", error: "Duplicate" });
      files.set(key, Buffer.concat(chunks));
      return respond(res, 200, {});
    }
    const [visibility, bucket, ...path] = parts.slice(1);
    if ((bucket === "media-privada" && (visibility !== "authenticated" || req.headers.apikey !== testKey))
      || (bucket === "media-publica" && (visibility !== "public" || req.headers.apikey))) {
      return respond(res, 403, {});
    }
    const key = [bucket, ...path].join("/");
    if (req.method !== "GET" || !files.has(key)) return respond(res, 404, {});
    downloads.push(key);
    if (key === failDownload) return respond(res, 503, {});
    try {
      await beforeDownload?.(key);
    } catch {
      return respond(res, 500, {});
    }
    res.writeHead(200, { "Content-Type": "image/webp" });
    res.end(files.get(key));
  }));
  return {
    storage: createMediaStorage({ origin: storageOrigin, key: testKey }),
    files,
    downloads,
    fail(key) { failDownload = key; },
    onDownload(hook) { beforeDownload = hook; },
    setPublicBucket(value) { bucketsPublic = value; },
  };
}
