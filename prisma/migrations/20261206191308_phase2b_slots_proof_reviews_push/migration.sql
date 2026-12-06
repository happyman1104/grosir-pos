-- AlterTable
ALTER TABLE `online_orders` ADD COLUMN `deliveryProofAt` DATETIME(3) NULL,
    ADD COLUMN `deliveryProofUrl` VARCHAR(500) NULL,
    ADD COLUMN `deliverySlotLabel` VARCHAR(80) NULL;

-- CreateTable
CREATE TABLE `order_reviews` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `onlineOrderId` VARCHAR(36) NOT NULL,
    `consumerAccountId` VARCHAR(36) NULL,
    `reviewerName` VARCHAR(150) NOT NULL,
    `rating` INTEGER NOT NULL,
    `comment` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `order_reviews_onlineOrderId_key`(`onlineOrderId`),
    INDEX `order_reviews_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    INDEX `order_reviews_tenantId_storeId_rating_idx`(`tenantId`, `storeId`, `rating`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `push_subscriptions` (
    `id` VARCHAR(36) NOT NULL,
    `consumerAccountId` VARCHAR(36) NULL,
    `tenantId` VARCHAR(36) NULL,
    `orderNumber` VARCHAR(64) NULL,
    `endpoint` VARCHAR(500) NOT NULL,
    `p256dh` VARCHAR(255) NOT NULL,
    `authKey` VARCHAR(255) NOT NULL,
    `userAgent` VARCHAR(255) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `push_subscriptions_endpoint_key`(`endpoint`),
    INDEX `push_subscriptions_consumerAccountId_isActive_idx`(`consumerAccountId`, `isActive`),
    INDEX `push_subscriptions_orderNumber_isActive_idx`(`orderNumber`, `isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `order_reviews` ADD CONSTRAINT `order_reviews_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_reviews` ADD CONSTRAINT `order_reviews_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_reviews` ADD CONSTRAINT `order_reviews_onlineOrderId_fkey` FOREIGN KEY (`onlineOrderId`) REFERENCES `online_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_reviews` ADD CONSTRAINT `order_reviews_consumerAccountId_fkey` FOREIGN KEY (`consumerAccountId`) REFERENCES `consumer_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `push_subscriptions` ADD CONSTRAINT `push_subscriptions_consumerAccountId_fkey` FOREIGN KEY (`consumerAccountId`) REFERENCES `consumer_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
