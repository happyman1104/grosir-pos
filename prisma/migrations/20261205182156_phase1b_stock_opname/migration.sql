-- CreateTable
CREATE TABLE `stock_opnames` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `opnameNumber` VARCHAR(64) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `notes` TEXT NULL,
    `createdByUserId` VARCHAR(36) NOT NULL,
    `completedByUserId` VARCHAR(36) NULL,
    `completedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `stock_opnames_tenantId_storeId_status_idx`(`tenantId`, `storeId`, `status`),
    INDEX `stock_opnames_tenantId_storeId_createdAt_idx`(`tenantId`, `storeId`, `createdAt`),
    UNIQUE INDEX `stock_opnames_tenantId_opnameNumber_key`(`tenantId`, `opnameNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_opname_items` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `opnameId` VARCHAR(36) NOT NULL,
    `productId` VARCHAR(36) NOT NULL,
    `systemQtyBase` DECIMAL(15, 3) NOT NULL DEFAULT 0,
    `countedQtyBase` DECIMAL(15, 3) NOT NULL,
    `varianceQtyBase` DECIMAL(15, 3) NOT NULL DEFAULT 0,
    `unitCostSnapshot` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `varianceValue` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `notes` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `stock_opname_items_tenantId_productId_idx`(`tenantId`, `productId`),
    UNIQUE INDEX `stock_opname_items_opnameId_productId_key`(`opnameId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `stock_opnames` ADD CONSTRAINT `stock_opnames_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_opnames` ADD CONSTRAINT `stock_opnames_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_opnames` ADD CONSTRAINT `stock_opnames_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `app_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_opnames` ADD CONSTRAINT `stock_opnames_completedByUserId_fkey` FOREIGN KEY (`completedByUserId`) REFERENCES `app_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_opname_items` ADD CONSTRAINT `stock_opname_items_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_opname_items` ADD CONSTRAINT `stock_opname_items_opnameId_fkey` FOREIGN KEY (`opnameId`) REFERENCES `stock_opnames`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_opname_items` ADD CONSTRAINT `stock_opname_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
