-- CreateTable: consumer_accounts
CREATE TABLE `consumer_accounts` (
    `id` VARCHAR(36) NOT NULL,
    `phone` VARCHAR(30) NOT NULL,
    `fullName` VARCHAR(150) NOT NULL,
    `email` VARCHAR(150) NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastLoginAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `consumer_accounts_phone_key`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: consumer_addresses
CREATE TABLE `consumer_addresses` (
    `id` VARCHAR(36) NOT NULL,
    `consumerId` VARCHAR(36) NOT NULL,
    `label` VARCHAR(50) NOT NULL,
    `recipientName` VARCHAR(150) NOT NULL,
    `recipientPhone` VARCHAR(30) NOT NULL,
    `fullAddress` TEXT NOT NULL,
    `notes` VARCHAR(300) NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `consumer_addresses_consumerId_isDefault_idx`(`consumerId`, `isDefault`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable: online_orders (tautan opsional ke akun pelanggan)
ALTER TABLE `online_orders`
    ADD COLUMN `consumerAccountId` VARCHAR(36) NULL;

-- CreateIndex
CREATE INDEX `online_orders_consumerAccountId_createdAt_idx` ON `online_orders`(`consumerAccountId`, `createdAt`);

-- AddForeignKey
ALTER TABLE `online_orders` ADD CONSTRAINT `online_orders_consumerAccountId_fkey` FOREIGN KEY (`consumerAccountId`) REFERENCES `consumer_accounts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `consumer_addresses` ADD CONSTRAINT `consumer_addresses_consumerId_fkey` FOREIGN KEY (`consumerId`) REFERENCES `consumer_accounts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
