ALTER TABLE "pachamole"."products"
    ADD COLUMN "description" TEXT,
    ADD COLUMN "image_alt" TEXT;

CREATE TABLE "pachamole"."product_photos" (
    "product_id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    CONSTRAINT "product_photos_pkey" PRIMARY KEY ("product_id"),
    CONSTRAINT "product_photos_size_check" CHECK (octet_length("bytes") BETWEEN 1 AND 2097152),
    CONSTRAINT "product_photos_version_check" CHECK ("version" ~ '^[0-9a-f]{64}$')
);

ALTER TABLE "pachamole"."product_photos"
    ADD CONSTRAINT "product_photos_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "pachamole"."products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
