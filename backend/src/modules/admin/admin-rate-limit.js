import { createHash } from "node:crypto";

export function limitAdminRequests(db, scope, limit, identify) {
  return async (req, res, next) => {
    const key = createHash("sha256").update(`${scope}:${identify(req)}`).digest("hex");
    // The same upsert resets expired windows and increments active ones under a row lock.
    const [counter] = await db.$queryRaw`
      INSERT INTO "pachamole"."admin_auth_rate_limits" AS bucket ("key", "count", "expires_at")
      VALUES (${key}, 1, statement_timestamp() + INTERVAL '15 minutes')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN bucket."expires_at" <= statement_timestamp() THEN 1
          ELSE LEAST(bucket."count" + 1, ${limit + 1}) END,
        "expires_at" = CASE WHEN bucket."expires_at" <= statement_timestamp()
          THEN EXCLUDED."expires_at" ELSE bucket."expires_at" END
      RETURNING "count" <= ${limit} AS allowed,
        GREATEST(1, CEIL(EXTRACT(EPOCH FROM "expires_at" - statement_timestamp())))::int AS "retryAfter"
    `;
    if (counter.allowed) return next();

    res.set("Retry-After", String(counter.retryAfter));
    return res.status(429).json({
      error: { code: "RATE_LIMITED", message: "Demasiadas solicitudes. Intenta nuevamente más tarde." },
    });
  };
}
