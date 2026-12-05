-- DropForeignKey
ALTER TABLE `product_price_tiers` DROP FOREIGN KEY `product_price_tiers_productUnitId_fkey`;

-- DropForeignKey
ALTER TABLE `product_price_tiers` DROP FOREIGN KEY `product_price_tiers_storeId_fkey`;

-- DropIndex
DROP INDEX `product_price_tiers_storeId_fkey` ON `product_price_tiers`;

-- AlterTable
ALTER TABLE `app_users` ADD COLUMN `tokenVersion` INTEGER NOT NULL DEFAULT 1;

-- AddForeignKey
ALTER TABLE `product_price_tiers` ADD CONSTRAINT `product_price_tiers_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_price_tiers` ADD CONSTRAINT `product_price_tiers_productUnitId_fkey` FOREIGN KEY (`productUnitId`) REFERENCES `product_units`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
