-- CreateTable
CREATE TABLE `stock_transfers` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `transferNumber` VARCHAR(64) NOT NULL,
    `sourceStoreId` VARCHAR(36) NOT NULL,
    `targetStoreId` VARCHAR(36) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'IN_TRANSIT',
    `notes` TEXT NULL,
    `cancelReason` VARCHAR(300) NULL,
    `dispatchedByUserId` VARCHAR(36) NOT NULL,
    `dispatchedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `receivedByUserId` VARCHAR(36) NULL,
    `receivedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `stock_transfers_tenantId_sourceStoreId_status_dispatchedAt_idx`(`tenantId`, `sourceStoreId`, `status`, `dispatchedAt`),
    INDEX `stock_transfers_tenantId_targetStoreId_status_dispatchedAt_idx`(`tenantId`, `targetStoreId`, `status`, `dispatchedAt`),
    INDEX `stock_transfers_dispatchedByUserId_idx`(`dispatchedByUserId`),
    INDEX `stock_transfers_receivedByUserId_idx`(`receivedByUserId`),
    UNIQUE INDEX `stock_transfers_tenantId_transferNumber_key`(`tenantId`, `transferNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_transfer_items` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `transferId` VARCHAR(36) NOT NULL,
    `productId` VARCHAR(36) NOT NULL,
    `productUnitId` VARCHAR(36) NULL,
    `productNameSnapshot` VARCHAR(200) NOT NULL,
    `skuSnapshot` VARCHAR(64) NOT NULL,
    `baseUnitSnapshot` VARCHAR(32) NOT NULL,
    `unitNameSnapshot` VARCHAR(50) NOT NULL,
    `factorToBaseSnapshot` DECIMAL(15, 3) NOT NULL,
    `sentQty` DECIMAL(15, 3) NOT NULL,
    `sentQtyBase` DECIMAL(15, 3) NOT NULL,
    `receivedQty` DECIMAL(15, 3) NOT NULL DEFAULT 0,
    `receivedQtyBase` DECIMAL(15, 3) NOT NULL DEFAULT 0,
    `unitCostSnapshot` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `discrepancyNotes` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `stock_transfer_items_transferId_idx`(`transferId`),
    INDEX `stock_transfer_items_tenantId_productId_idx`(`tenantId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `suppliers` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `contactName` VARCHAR(150) NULL,
    `phoneWhatsapp` VARCHAR(30) NULL,
    `email` VARCHAR(150) NULL,
    `address` TEXT NULL,
    `notes` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `suppliers_tenantId_isActive_name_idx`(`tenantId`, `isActive`, `name`),
    UNIQUE INDEX `suppliers_tenantId_code_key`(`tenantId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_orders` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `supplierId` VARCHAR(36) NOT NULL,
    `poNumber` VARCHAR(64) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
    `subtotal` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `discountTotal` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `taxTotal` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `grandTotal` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `cancelReason` VARCHAR(300) NULL,
    `orderedAt` DATETIME(3) NULL,
    `receivedAt` DATETIME(3) NULL,
    `createdByUserId` VARCHAR(36) NOT NULL,
    `receivedByUserId` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `purchase_orders_tenantId_storeId_status_createdAt_idx`(`tenantId`, `storeId`, `status`, `createdAt`),
    INDEX `purchase_orders_tenantId_supplierId_createdAt_idx`(`tenantId`, `supplierId`, `createdAt`),
    INDEX `purchase_orders_createdByUserId_idx`(`createdByUserId`),
    INDEX `purchase_orders_receivedByUserId_idx`(`receivedByUserId`),
    UNIQUE INDEX `purchase_orders_tenantId_poNumber_key`(`tenantId`, `poNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_order_items` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `poId` VARCHAR(36) NOT NULL,
    `productId` VARCHAR(36) NOT NULL,
    `productUnitId` VARCHAR(36) NULL,
    `productNameSnapshot` VARCHAR(200) NOT NULL,
    `skuSnapshot` VARCHAR(64) NOT NULL,
    `baseUnitSnapshot` VARCHAR(32) NOT NULL,
    `unitNameSnapshot` VARCHAR(50) NOT NULL,
    `factorToBaseSnapshot` DECIMAL(15, 3) NOT NULL,
    `orderedQty` DECIMAL(15, 3) NOT NULL,
    `orderedQtyBase` DECIMAL(15, 3) NOT NULL,
    `receivedQty` DECIMAL(15, 3) NOT NULL DEFAULT 0,
    `receivedQtyBase` DECIMAL(15, 3) NOT NULL DEFAULT 0,
    `unitCost` DECIMAL(15, 2) NOT NULL,
    `lineTotal` DECIMAL(15, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `purchase_order_items_poId_idx`(`poId`),
    INDEX `purchase_order_items_tenantId_productId_idx`(`tenantId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_sourceStoreId_fkey` FOREIGN KEY (`sourceStoreId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_targetStoreId_fkey` FOREIGN KEY (`targetStoreId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_dispatchedByUserId_fkey` FOREIGN KEY (`dispatchedByUserId`) REFERENCES `app_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_receivedByUserId_fkey` FOREIGN KEY (`receivedByUserId`) REFERENCES `app_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfer_items` ADD CONSTRAINT `stock_transfer_items_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfer_items` ADD CONSTRAINT `stock_transfer_items_transferId_fkey` FOREIGN KEY (`transferId`) REFERENCES `stock_transfers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfer_items` ADD CONSTRAINT `stock_transfer_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfer_items` ADD CONSTRAINT `stock_transfer_items_productUnitId_fkey` FOREIGN KEY (`productUnitId`) REFERENCES `product_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `suppliers` ADD CONSTRAINT `suppliers_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `app_users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_receivedByUserId_fkey` FOREIGN KEY (`receivedByUserId`) REFERENCES `app_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_poId_fkey` FOREIGN KEY (`poId`) REFERENCES `purchase_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_productUnitId_fkey` FOREIGN KEY (`productUnitId`) REFERENCES `product_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
