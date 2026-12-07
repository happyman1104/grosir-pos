-- AlterTable
ALTER TABLE `online_orders` ADD COLUMN `paymentChannel` VARCHAR(32) NULL,
    ADD COLUMN `paymentExpiresAt` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `payment_transactions` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `onlineOrderId` VARCHAR(36) NOT NULL,
    `provider` VARCHAR(24) NOT NULL DEFAULT 'MOCK',
    `channel` VARCHAR(32) NOT NULL,
    `externalOrderId` VARCHAR(80) NOT NULL,
    `providerTransactionId` VARCHAR(120) NULL,
    `grossAmount` DECIMAL(15, 2) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `qrString` TEXT NULL,
    `vaNumber` VARCHAR(64) NULL,
    `bankCode` VARCHAR(24) NULL,
    `paymentUrl` VARCHAR(500) NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `paidAt` DATETIME(3) NULL,
    `rawResponse` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payment_transactions_externalOrderId_key`(`externalOrderId`),
    INDEX `payment_transactions_onlineOrderId_createdAt_idx`(`onlineOrderId`, `createdAt`),
    INDEX `payment_transactions_status_expiresAt_idx`(`status`, `expiresAt`),
    INDEX `payment_transactions_tenantId_storeId_createdAt_idx`(`tenantId`, `storeId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `online_orders_status_paymentStatus_paymentExpiresAt_idx` ON `online_orders`(`status`, `paymentStatus`, `paymentExpiresAt`);

-- AddForeignKey
ALTER TABLE `payment_transactions` ADD CONSTRAINT `payment_transactions_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_transactions` ADD CONSTRAINT `payment_transactions_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_transactions` ADD CONSTRAINT `payment_transactions_onlineOrderId_fkey` FOREIGN KEY (`onlineOrderId`) REFERENCES `online_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
