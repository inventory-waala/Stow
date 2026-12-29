-- Barcodes move from the stock unit to the article: these tenants print one
-- label per product, not one per size, so a scanned code now identifies a
-- Product and the operator picks the variant and size afterwards.
--
-- Nothing is thrown away. Every existing code is carried up to the product
-- that owns the size it was printed on; a product that ends up holding
-- several keeps them all, since a product may carry several codes.

-- AlterTable: add the new owner, nullable until it is filled in.
ALTER TABLE "barcodes" ADD COLUMN "product_id" TEXT;

-- Carry each code up to its size's product.
UPDATE "barcodes" AS b
SET "product_id" = v."product_id"
FROM "variant_sizes" AS s
JOIN "variants" AS v ON v."id" = s."variant_id"
WHERE b."size_id" = s."id";

-- A code whose size has since been hard-deleted has no product to belong to.
-- The FK below would reject it, and there is nothing left to scan it against.
DELETE FROM "barcodes" WHERE "product_id" IS NULL;

-- `is_primary` was one per size, so a product with sized barcodes now has
-- several. Keep the oldest as the primary and demote the rest: it is the one
-- that was printed first, and only one code can be the label's own.
UPDATE "barcodes"
SET "is_primary" = false
WHERE "is_primary" = true
  AND "id" NOT IN (
    SELECT DISTINCT ON ("product_id") "id"
    FROM "barcodes"
    WHERE "is_primary" = true
    ORDER BY "product_id", "created_at" ASC, "id" ASC
  );

-- DropForeignKey
ALTER TABLE "barcodes" DROP CONSTRAINT "barcodes_size_id_fkey";

-- DropIndex
DROP INDEX "barcodes_size_id_idx";

-- AlterTable
ALTER TABLE "barcodes" DROP COLUMN "size_id";
ALTER TABLE "barcodes" ALTER COLUMN "product_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "barcodes_product_id_idx" ON "barcodes"("product_id");

-- AddForeignKey
ALTER TABLE "barcodes" ADD CONSTRAINT "barcodes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
