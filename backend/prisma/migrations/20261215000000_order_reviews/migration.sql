BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TYPE "pachamole"."review_status" AS ENUM ('pending', 'published', 'hidden');

CREATE TABLE "pachamole"."order_reviews" (
    "order_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" VARCHAR(500) NOT NULL,
    "status" "pachamole"."review_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_reviews_pkey" PRIMARY KEY ("order_id"),
    CONSTRAINT "order_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
    CONSTRAINT "order_reviews_comment_check" CHECK (length(btrim("comment")) > 0),
    CONSTRAINT "order_reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pachamole"."orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "order_reviews_status_created_at_order_id_idx" ON "pachamole"."order_reviews"("status", "created_at", "order_id");

COMMIT;
