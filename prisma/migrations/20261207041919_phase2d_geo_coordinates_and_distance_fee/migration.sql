-- AlterTable
ALTER TABLE `consumer_addresses` ADD COLUMN `latitude` DECIMAL(10, 7) NULL,
    ADD COLUMN `longitude` DECIMAL(10, 7) NULL;

-- AlterTable
ALTER TABLE `online_orders` ADD COLUMN `deliveryDistanceKm` DECIMAL(8, 2) NULL,
    ADD COLUMN `deliveryLatitude` DECIMAL(10, 7) NULL,
    ADD COLUMN `deliveryLongitude` DECIMAL(10, 7) NULL;

-- AlterTable
ALTER TABLE `stores` ADD COLUMN `deliveryFeePerKm` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `latitude` DECIMAL(10, 7) NULL,
    ADD COLUMN `longitude` DECIMAL(10, 7) NULL,
    ADD COLUMN `maxDeliveryRadiusKm` DECIMAL(8, 2) NULL;
