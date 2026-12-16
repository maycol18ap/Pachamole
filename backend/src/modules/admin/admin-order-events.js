import { findValidAdminSession } from "./admin-session.js";

const heartbeatMs = 15_000;
const maxConnections = 20;

export function createAdminOrderEvents(db) {
  const listeners = new Set();

  function connect(req, res) {
    if (req.method === "HEAD") return res.status(204).end();
    if (listeners.size >= maxConnections) {
      return res.set("Retry-After", "5").status(503).json({
        error: { code: "ADMIN_ORDER_EVENTS_BUSY", message: "El canal de pedidos no está disponible." },
      });
    }

    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    });

    let timer;
    function cleanup() {
      clearTimeout(timer);
      listeners.delete(write);
    }

    function close() {
      cleanup();
      if (!res.destroyed && !res.writableEnded) res.end();
    }

    function write(frame) {
      if (res.destroyed || res.writableEnded) {
        cleanup();
        return;
      }
      if (!res.write(frame)) {
        cleanup();
        res.destroy();
      }
    }

    async function heartbeat() {
      try {
        const session = await findValidAdminSession(db, req.adminSession.tokenHash);
        if (!listeners.has(write)) return;
        if (!session) {
          write("event: session-ended\ndata: {}\n\n");
          close();
          return;
        }
        write(": heartbeat\n\n");
        if (listeners.has(write)) timer = setTimeout(heartbeat, heartbeatMs);
      } catch {
        close();
      }
    }

    res.once("close", cleanup);
    res.once("error", cleanup);
    listeners.add(write);
    write("retry: 5000\n\n");
    if (listeners.has(write)) timer = setTimeout(heartbeat, heartbeatMs);
  }

  function publish() {
    for (const write of listeners) write("event: orders-changed\ndata: {}\n\n");
  }

  return { connect, publish };
}
