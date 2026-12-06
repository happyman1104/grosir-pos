-- AlterTable
ALTER TABLE `consumer_accounts` ADD COLUMN `tokenVersion` INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE `used_supervisor_tokens` (
    `jti` VARCHAR(64) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `scope` VARCHAR(20) NOT NULL,
    `approverUserId` VARCHAR(36) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `usedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `used_supervisor_tokens_expiresAt_idx`(`expiresAt`),
    INDEX `used_supervisor_tokens_tenantId_usedAt_idx`(`tenantId`, `usedAt`),
    PRIMARY KEY (`jti`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
