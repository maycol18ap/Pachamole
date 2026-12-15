BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "pachamole"."order_reviews" ADD COLUMN "author_name" VARCHAR(40);

COMMIT;
