BEGIN;

CREATE TABLE "pachamole"."home_exam_notice" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "visible" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "home_exam_notice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "home_exam_notice_singleton_check" CHECK ("id" = 1)
);

INSERT INTO "pachamole"."home_exam_notice" DEFAULT VALUES;

COMMIT;
