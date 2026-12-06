-- AlterTable
ALTER TABLE "pachamole"."order_items" ADD COLUMN     "cost_version_id" UUID;

-- CreateTable
CREATE TABLE "pachamole"."product_cost_sheets" (
    "product_id" UUID NOT NULL,
    "current_version_id" UUID NOT NULL,

    CONSTRAINT "product_cost_sheets_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "pachamole"."product_cost_versions" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "admin_username" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "formula_version" INTEGER NOT NULL,
    "source_sheet" TEXT,
    "inputs" JSONB NOT NULL,
    "results" JSONB NOT NULL,

    CONSTRAINT "product_cost_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_cost_versions_product_id_created_at_id_idx" ON "pachamole"."product_cost_versions"("product_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "product_cost_versions_admin_id_idx" ON "pachamole"."product_cost_versions"("admin_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_cost_versions_product_id_id_key" ON "pachamole"."product_cost_versions"("product_id", "id");

-- CreateIndex
CREATE INDEX "order_items_product_id_cost_version_id_idx" ON "pachamole"."order_items"("product_id", "cost_version_id");

-- AddForeignKey
ALTER TABLE "pachamole"."product_cost_sheets" ADD CONSTRAINT "product_cost_sheets_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "pachamole"."products"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pachamole"."product_cost_sheets" ADD CONSTRAINT "product_cost_sheets_product_id_current_version_id_fkey" FOREIGN KEY ("product_id", "current_version_id") REFERENCES "pachamole"."product_cost_versions"("product_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pachamole"."product_cost_versions" ADD CONSTRAINT "product_cost_versions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "pachamole"."products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pachamole"."product_cost_versions" ADD CONSTRAINT "product_cost_versions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "pachamole"."admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pachamole"."order_items" ADD CONSTRAINT "order_items_product_id_cost_version_id_fkey" FOREIGN KEY ("product_id", "cost_version_id") REFERENCES "pachamole"."product_cost_versions"("product_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

