BEGIN;

ALTER TABLE "pachamole"."admins"
  ADD COLUMN "username" VARCHAR(64),
  ADD COLUMN "password_hash" TEXT,
  ADD CONSTRAINT "admins_credentials_check" CHECK (
    ("username" IS NULL AND "password_hash" IS NULL)
    OR (
      "username" IS NOT NULL AND "password_hash" IS NOT NULL
      AND "username" COLLATE "C" ~ '^[a-z0-9][a-z0-9._-]{2,63}$'
      AND "password_hash" LIKE '$argon2id$%'
    )
  );

CREATE UNIQUE INDEX "admins_username_key" ON "pachamole"."admins"("username");

CREATE TABLE "pachamole"."admin_sessions" (
  "token_hash" CHAR(64) NOT NULL,
  "admin_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "last_activity_at" TIMESTAMPTZ(3) NOT NULL,
  "revoked_at" TIMESTAMPTZ(3),
  CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("token_hash"),
  CONSTRAINT "admin_sessions_admin_id_fkey" FOREIGN KEY ("admin_id")
    REFERENCES "pachamole"."admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "admin_sessions_admin_id_idx" ON "pachamole"."admin_sessions"("admin_id");
CREATE INDEX "admin_sessions_expires_at_idx" ON "pachamole"."admin_sessions"("expires_at");

CREATE TABLE "pachamole"."admin_auth_rate_limits" (
  "key" CHAR(64) NOT NULL,
  "count" INTEGER NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "admin_auth_rate_limits_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "admin_auth_rate_limits_expires_at_idx" ON "pachamole"."admin_auth_rate_limits"("expires_at");

COMMIT;
