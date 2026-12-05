-- CreateIndex
CREATE INDEX `products_tenantId_isActive_isOnlineVisible_idx` ON `products`(`tenantId`, `isActive`, `isOnlineVisible`);

-- CreateIndex
CREATE INDEX `sales_tenantId_soldAt_idx` ON `sales`(`tenantId`, `soldAt`);

-- CreateIndex
CREATE INDEX `sales_tenantId_storeId_status_idx` ON `sales`(`tenantId`, `storeId`, `status`);

-- CreateIndex
CREATE INDEX `stock_balances_tenantId_productId_idx` ON `stock_balances`(`tenantId`, `productId`);

-- CreateIndex
CREATE INDEX `stock_balances_tenantId_storeId_hasShortage_idx` ON `stock_balances`(`tenantId`, `storeId`, `hasShortage`);

-- CreateIndex
CREATE INDEX `stock_movements_tenantId_storeId_occurredAt_idx` ON `stock_movements`(`tenantId`, `storeId`, `occurredAt`);
