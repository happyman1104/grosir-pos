-- AlterTable
ALTER TABLE `sales` ADD COLUMN `shiftId` VARCHAR(36) NULL;

-- CreateTable
CREATE TABLE `sale_returns` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `saleId` VARCHAR(36) NOT NULL,
    `shiftId` VARCHAR(36) NULL,
    `deviceId` VARCHAR(36) NULL,
    `processedByUserId` VARCHAR(36) NOT NULL,
    `returnNumber` VARCHAR(64) NOT NULL,
    `refundMethod` VARCHAR(32) NOT NULL DEFAULT 'CASH',
    `refundTotal` DECIMAL(15, 2) NOT NULL,
    `reason` VARCHAR(300) NOT NULL,
    `returnedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sale_returns_saleId_idx`(`saleId`),
    INDEX `sale_returns_tenantId_storeId_returnedAt_idx`(`tenantId`, `storeId`, `returnedAt`),
    INDEX `sale_returns_shiftId_idx`(`shiftId`),
    UNIQUE INDEX `sale_returns_tenantId_returnNumber_key`(`tenantId`, `returnNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sale_return_items` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `saleReturnId` VARCHAR(36) NOT NULL,
    `saleItemId` VARCHAR(36) NOT NULL,
    `productId` VARCHAR(36) NOT NULL,
    `productNameSnapshot` VARCHAR(200) NOT NULL,
    `skuSnapshot` VARCHAR(64) NOT NULL,
    `unitNameSnapshot` VARCHAR(50) NOT NULL,
    `factorToBaseSnapshot` DECIMAL(15, 3) NOT NULL,
    `qty` DECIMAL(15, 3) NOT NULL,
    `qtyBase` DECIMAL(15, 3) NOT NULL,
    `unitPriceSnapshot` DECIMAL(15, 2) NOT NULL,
    `costPriceSnapshot` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `refundAmount` DECIMAL(15, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sale_return_items_saleReturnId_idx`(`saleReturnId`),
    INDEX `sale_return_items_saleItemId_idx`(`saleItemId`),
    INDEX `sale_return_items_tenantId_storeId_productId_idx`(`tenantId`, `storeId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cashier_shifts` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `deviceId` VARCHAR(36) NULL,
    `openedByUserId` VARCHAR(36) NOT NULL,
    `closedByUserId` VARCHAR(36) NULL,
    `shiftNumber` VARCHAR(64) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `openingCash` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `expectedCash` DECIMAL(15, 2) NULL,
    `closingCashActual` DECIMAL(15, 2) NULL,
    `cashDifference` DECIMAL(15, 2) NULL,
    `totalSalesCount` INTEGER NOT NULL DEFAULT 0,
    `totalSalesAmount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `cashSalesAmount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `nonCashSalesAmount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `cashRefundsAmount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `cashInTotal` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `cashOutTotal` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `openingNotes` TEXT NULL,
    `closingNotes` TEXT NULL,
    `openedAt` DATETIME(3) NOT NULL,
    `closedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `cashier_shifts_tenantId_storeId_status_idx`(`tenantId`, `storeId`, `status`),
    INDEX `cashier_shifts_tenantId_storeId_openedAt_idx`(`tenantId`, `storeId`, `openedAt`),
    INDEX `cashier_shifts_deviceId_idx`(`deviceId`),
    UNIQUE INDEX `cashier_shifts_tenantId_shiftNumber_key`(`tenantId`, `shiftNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shift_cash_movements` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `shiftId` VARCHAR(36) NOT NULL,
    `actorUserId` VARCHAR(36) NOT NULL,
    `movementType` VARCHAR(20) NOT NULL,
    `amount` DECIMAL(15, 2) NOT NULL,
    `reason` VARCHAR(255) NOT NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `shift_cash_movements_shiftId_occurredAt_idx`(`shiftId`, `occurredAt`),
    INDEX `shift_cash_movements_tenantId_storeId_occurredAt_idx`(`tenantId`, `storeId`, `occurredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `sales_shiftId_idx` ON `sales`(`shiftId`);

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `cashier_shifts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `cashier_shifts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_processedByUserId_fkey` FOREIGN KEY (`processedByUserId`) REFERENCES `app_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_return_items` ADD CONSTRAINT `sale_return_items_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_return_items` ADD CONSTRAINT `sale_return_items_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_return_items` ADD CONSTRAINT `sale_return_items_saleReturnId_fkey` FOREIGN KEY (`saleReturnId`) REFERENCES `sale_returns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_return_items` ADD CONSTRAINT `sale_return_items_saleItemId_fkey` FOREIGN KEY (`saleItemId`) REFERENCES `sale_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_return_items` ADD CONSTRAINT `sale_return_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cashier_shifts` ADD CONSTRAINT `cashier_shifts_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cashier_shifts` ADD CONSTRAINT `cashier_shifts_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cashier_shifts` ADD CONSTRAINT `cashier_shifts_deviceId_fkey` FOREIGN KEY (`deviceId`) REFERENCES `devices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cashier_shifts` ADD CONSTRAINT `cashier_shifts_openedByUserId_fkey` FOREIGN KEY (`openedByUserId`) REFERENCES `app_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cashier_shifts` ADD CONSTRAINT `cashier_shifts_closedByUserId_fkey` FOREIGN KEY (`closedByUserId`) REFERENCES `app_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shift_cash_movements` ADD CONSTRAINT `shift_cash_movements_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shift_cash_movements` ADD CONSTRAINT `shift_cash_movements_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shift_cash_movements` ADD CONSTRAINT `shift_cash_movements_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `cashier_shifts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shift_cash_movements` ADD CONSTRAINT `shift_cash_movements_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `app_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
