ALTER TABLE "pachamole"."product_photos"
    ADD COLUMN "storage_path" TEXT,
    ADD CONSTRAINT "product_photos_storage_path_check"
        CHECK ("storage_path" = 'productos/' || "product_id"::text || '/' || "version" || '.webp');

ALTER TABLE "pachamole"."home_banners"
    ADD COLUMN "storage_path" TEXT,
    ADD CONSTRAINT "home_banners_storage_path_check"
        CHECK ("storage_path" = 'banners/' || "id"::text || '/' || "image_version" || '.webp');
