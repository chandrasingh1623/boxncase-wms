-- CreateTable: Tenant
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'free',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: Tenant slug unique
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");

-- Insert default tenant for existing data
INSERT INTO "Tenant" ("id", "slug", "name", "plan", "settings", "createdAt", "updatedAt")
VALUES ('default-tenant', 'boxncase', 'BoxNCase', 'free', '{}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- ============================================================
-- Add tenantId columns as NULLABLE first
-- ============================================================
ALTER TABLE "User" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "Product" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "InventoryTransaction" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "Order" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "Shipment" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "InventoryBatch" ADD COLUMN "tenantId" TEXT;

-- ============================================================
-- Backfill all existing rows with default tenant
-- ============================================================
UPDATE "User" SET "tenantId" = 'default-tenant' WHERE "tenantId" IS NULL;
UPDATE "Product" SET "tenantId" = 'default-tenant' WHERE "tenantId" IS NULL;
UPDATE "InventoryTransaction" SET "tenantId" = 'default-tenant' WHERE "tenantId" IS NULL;
UPDATE "Order" SET "tenantId" = 'default-tenant' WHERE "tenantId" IS NULL;
UPDATE "OrderItem" SET "tenantId" = 'default-tenant' WHERE "tenantId" IS NULL;
UPDATE "Shipment" SET "tenantId" = 'default-tenant' WHERE "tenantId" IS NULL;
UPDATE "InventoryBatch" SET "tenantId" = 'default-tenant' WHERE "tenantId" IS NULL;

-- ============================================================
-- Make tenantId NOT NULL
-- ============================================================
ALTER TABLE "User" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "Product" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "InventoryTransaction" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "Order" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "OrderItem" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "Shipment" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "InventoryBatch" ALTER COLUMN "tenantId" SET NOT NULL;

-- ============================================================
-- Drop old unique constraints
-- ============================================================
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_email_key";
ALTER TABLE "Product" DROP CONSTRAINT IF EXISTS "Product_sku_key";
ALTER TABLE "Product" DROP CONSTRAINT IF EXISTS "Product_shopifyProductId_key";
ALTER TABLE "Product" DROP CONSTRAINT IF EXISTS "Product_shopifyVariantId_key";
ALTER TABLE "Order" DROP CONSTRAINT IF EXISTS "Order_shopifyOrderId_key";

-- Drop old single-column indexes that are replaced by composite ones
DROP INDEX IF EXISTS "Product_sku_idx";
DROP INDEX IF EXISTS "Product_shopifyProductId_idx";
DROP INDEX IF EXISTS "Order_shopifyOrderId_idx";
DROP INDEX IF EXISTS "Order_status_idx";

-- ============================================================
-- Add composite unique constraints
-- ============================================================
CREATE UNIQUE INDEX "User_tenantId_email_key" ON "User"("tenantId", "email");
CREATE UNIQUE INDEX "Product_tenantId_sku_key" ON "Product"("tenantId", "sku");
CREATE UNIQUE INDEX "Product_tenantId_shopifyProductId_key" ON "Product"("tenantId", "shopifyProductId");
CREATE UNIQUE INDEX "Product_tenantId_shopifyVariantId_key" ON "Product"("tenantId", "shopifyVariantId");
CREATE UNIQUE INDEX "Order_tenantId_shopifyOrderId_key" ON "Order"("tenantId", "shopifyOrderId");

-- ============================================================
-- Add tenant indexes
-- ============================================================
CREATE INDEX "User_tenantId_idx" ON "User"("tenantId");
CREATE INDEX "Product_tenantId_idx" ON "Product"("tenantId");
CREATE INDEX "Product_tenantId_sku_idx" ON "Product"("tenantId", "sku");
CREATE INDEX "Product_tenantId_shopifyProductId_idx" ON "Product"("tenantId", "shopifyProductId");
CREATE INDEX "InventoryTransaction_tenantId_idx" ON "InventoryTransaction"("tenantId");
CREATE INDEX "Order_tenantId_idx" ON "Order"("tenantId");
CREATE INDEX "Order_tenantId_shopifyOrderId_idx" ON "Order"("tenantId", "shopifyOrderId");
CREATE INDEX "Order_tenantId_status_idx" ON "Order"("tenantId", "status");
CREATE INDEX "OrderItem_tenantId_idx" ON "OrderItem"("tenantId");
CREATE INDEX "Shipment_tenantId_idx" ON "Shipment"("tenantId");
CREATE INDEX "InventoryBatch_tenantId_idx" ON "InventoryBatch"("tenantId");

-- ============================================================
-- Add foreign keys to Tenant
-- ============================================================
ALTER TABLE "User" ADD CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryBatch" ADD CONSTRAINT "InventoryBatch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
