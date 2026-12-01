-- AlterTable: stores (konfigurasi etalase O2O per cabang)
ALTER TABLE `stores`
    ADD COLUMN `isOnlineEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `onlineDeliveryEnabled` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `onlinePickupEnabled` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `deliveryFee` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `minOrderAmount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `freeDeliveryMinAmount` DECIMAL(15, 2) NULL,
    ADD COLUMN `onlineWhatsapp` VARCHAR(30) NULL,
    ADD COLUMN `onlinePaymentNotes` TEXT NULL;

-- AlterTable: products (foto produk & visibilitas etalase online)
ALTER TABLE `products`
    ADD COLUMN `imageUrl` VARCHAR(500) NULL,
    ADD COLUMN `isOnlineVisible` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: sales (sumber transaksi POS vs ONLINE & relasi 1-ke-1 ke pesanan online)
ALTER TABLE `sales`
    ADD COLUMN `channel` VARCHAR(20) NOT NULL DEFAULT 'POS',
    ADD COLUMN `onlineOrderId` VARCHAR(36) NULL;

-- CreateTable: online_orders
CREATE TABLE `online_orders` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `customerId` VARCHAR(36) NULL,
    `handledByUserId` VARCHAR(36) NULL,
    `orderNumber` VARCHAR(64) NOT NULL,
    `publicToken` VARCHAR(64) NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'NEW',
    `fulfillmentType` VARCHAR(20) NOT NULL,
    `paymentMethod` VARCHAR(32) NOT NULL,
    `paymentStatus` VARCHAR(20) NOT NULL DEFAULT 'UNPAID',
    `paymentReference` VARCHAR(120) NULL,
    `customerName` VARCHAR(150) NOT NULL,
    `customerPhone` VARCHAR(30) NOT NULL,
    `deliveryAddress` TEXT NULL,
    `deliveryNotes` TEXT NULL,
    `subtotal` DECIMAL(15, 2) NOT NULL,
    `wholesaleSavings` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `deliveryFee` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `grandTotal` DECIMAL(15, 2) NOT NULL,
    `stockReserved` BOOLEAN NOT NULL DEFAULT false,
    `cancelReason` VARCHAR(300) NULL,
    `confirmedAt` DATETIME(3) NULL,
    `preparedAt` DATETIME(3) NULL,
    `dispatchedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `online_orders_orderNumber_key`(`orderNumber`),
    INDEX `online_orders_tenantId_storeId_status_createdAt_idx`(`tenantId`, `storeId`, `status`, `createdAt`),
    INDEX `online_orders_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    INDEX `online_orders_customerId_idx`(`customerId`),
    INDEX `online_orders_handledByUserId_idx`(`handledByUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: online_order_items
CREATE TABLE `online_order_items` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `storeId` VARCHAR(36) NOT NULL,
    `orderId` VARCHAR(36) NOT NULL,
    `productId` VARCHAR(36) NOT NULL,
    `productUnitId` VARCHAR(36) NULL,
    `productNameSnapshot` VARCHAR(200) NOT NULL,
    `skuSnapshot` VARCHAR(64) NOT NULL,
    `unitNameSnapshot` VARCHAR(50) NOT NULL,
    `factorToBaseSnapshot` DECIMAL(15, 3) NOT NULL,
    `qty` DECIMAL(15, 3) NOT NULL,
    `qtyBase` DECIMAL(15, 3) NOT NULL,
    `regularUnitPriceSnapshot` DECIMAL(15, 2) NOT NULL,
    `unitPriceSnapshot` DECIMAL(15, 2) NOT NULL,
    `costPriceSnapshot` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `appliedTierLabel` VARCHAR(80) NULL,
    `lineTotal` DECIMAL(15, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `online_order_items_orderId_idx`(`orderId`),
    INDEX `online_order_items_tenantId_storeId_productId_idx`(`tenantId`, `storeId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex: sales.onlineOrderId unique
CREATE UNIQUE INDEX `sales_onlineOrderId_key` ON `sales`(`onlineOrderId`);

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_onlineOrderId_fkey` FOREIGN KEY (`onlineOrderId`) REFERENCES `online_orders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `online_orders` ADD CONSTRAINT `online_orders_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `online_orders` ADD CONSTRAINT `online_orders_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `online_orders` ADD CONSTRAINT `online_orders_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `online_orders` ADD CONSTRAINT `online_orders_handledByUserId_fkey` FOREIGN KEY (`handledByUserId`) REFERENCES `app_users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `online_order_items` ADD CONSTRAINT `online_order_items_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `online_order_items` ADD CONSTRAINT `online_order_items_storeId_fkey` FOREIGN KEY (`storeId`) REFERENCES `stores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `online_order_items` ADD CONSTRAINT `online_order_items_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `online_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `online_order_items` ADD CONSTRAINT `online_order_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `online_order_items` ADD CONSTRAINT `online_order_items_productUnitId_fkey` FOREIGN KEY (`productUnitId`) REFERENCES `product_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
