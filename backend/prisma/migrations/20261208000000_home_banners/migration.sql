CREATE TABLE "pachamole"."home_banners" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "image_alt" VARCHAR(200) NOT NULL,
    "position" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL,
    "expected_price_minor" INTEGER,
    "image_version" TEXT NOT NULL,
    "image_bytes" BYTEA NOT NULL,
    CONSTRAINT "home_banners_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "home_banners_position_check" CHECK ("position" > 0),
    CONSTRAINT "home_banners_price_check" CHECK ("expected_price_minor" >= 0),
    CONSTRAINT "home_banners_image_version_check" CHECK ("image_version" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "home_banners_image_size_check" CHECK (octet_length("image_bytes") BETWEEN 1 AND 2097152),
    CONSTRAINT "home_banners_product_id_fkey"
        FOREIGN KEY ("product_id") REFERENCES "pachamole"."products"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "home_banners_product_id_idx" ON "pachamole"."home_banners"("product_id");
CREATE INDEX "home_banners_position_id_idx" ON "pachamole"."home_banners"("position", "id");
