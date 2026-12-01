-- Scope deviceCode uniqueness per store (branch) instead of tenant-wide
-- Allows branches under the same tenant to independently use KASIR-01, KASIR-02, etc.
DROP INDEX `devices_tenantId_deviceCode_key` ON `devices`;

CREATE UNIQUE INDEX `devices_tenantId_storeId_deviceCode_key` ON `devices`(`tenantId`, `storeId`, `deviceCode`);
