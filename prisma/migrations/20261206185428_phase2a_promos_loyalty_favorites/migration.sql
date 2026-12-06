-- AlterTable
ALTER TABLE `customers` ADD COLUMN `loyaltyPoints` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `online_orders` ADD COLUMN `loyaltyDiscount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `loyaltyPointsEarned` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `loyaltyPointsRedeemed` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `promoVoucherId` VARCHAR(36) NULL,
    ADD COLUMN `voucherCode` VARCHAR(40) NULL,
    ADD COLUMN `voucherDiscount` DECIMAL(15, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `sales` ADD COLUMN `loyaltyPointsEarned` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `tenants` ADD COLUMN `loyaltyEarnRateAmount` DECIMAL(15, 2) NOT NULL DEFAULT 10000.00,
    ADD COLUMN `loyaltyEnabled` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `loyaltyPointValue` DECIMAL(15, 2) NOT NULL DEFAULT 100.00;

-- CreateTable
CREATE TABLE `promo_vouchers` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `description` VARCHAR(300) NULL,
    `discountType` VARCHAR(24) NOT NULL,
    `discountValue` DECIMAL(15, 2) NOT NULL,
    `maxDiscountAmount` DECIMAL(15, 2) NULL,
    `minOrderAmount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `usageLimit` INTEGER NULL,
    `usedCount` INTEGER NOT NULL DEFAULT 0,
    `startsAt` DATETIME(3) NULL,
    `endsAt` DATETIME(3) NULL,
    `isPublic` BOOLEAN NOT NULL DEFAULT true,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `promo_vouchers_tenantId_isActive_isPublic_idx`(`tenantId`, `isActive`, `isPublic`),
    UNIQUE INDEX `promo_vouchers_tenantId_code_key`(`tenantId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `loyalty_point_ledgers` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `customerId` VARCHAR(36) NOT NULL,
    `entryType` VARCHAR(24) NOT NULL,
    `pointsDelta` INTEGER NOT NULL,
    `balanceAfter` INTEGER NOT NULL,
    `referenceType` VARCHAR(32) NOT NULL,
    `referenceId` VARCHAR(36) NULL,
    `notes` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `loyalty_point_ledgers_tenantId_customerId_createdAt_idx`(`tenantId`, `customerId`, `createdAt`),
    INDEX `loyalty_point_ledgers_referenceType_referenceId_idx`(`referenceType`, `referenceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consumer_favorites` (
    `id` VARCHAR(36) NOT NULL,
    `consumerAccountId` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `productId` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `consumer_favorites_consumerAccountId_tenantId_idx`(`consumerAccountId`, `tenantId`),
    UNIQUE INDEX `consumer_favorites_consumerAccountId_tenantId_productId_key`(`consumerAccountId`, `tenantId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `online_orders` ADD CONSTRAINT `online_orders_promoVoucherId_fkey` FOREIGN KEY (`promoVoucherId`) REFERENCES `promo_vouchers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `promo_vouchers` ADD CONSTRAINT `promo_vouchers_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loyalty_point_ledgers` ADD CONSTRAINT `loyalty_point_ledgers_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loyalty_point_ledgers` ADD CONSTRAINT `loyalty_point_ledgers_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `consumer_favorites` ADD CONSTRAINT `consumer_favorites_consumerAccountId_fkey` FOREIGN KEY (`consumerAccountId`) REFERENCES `consumer_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `consumer_favorites` ADD CONSTRAINT `consumer_favorites_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `consumer_favorites` ADD CONSTRAINT `consumer_favorites_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
