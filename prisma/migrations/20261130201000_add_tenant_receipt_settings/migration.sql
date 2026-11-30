-- AlterTable
ALTER TABLE `tenants`
  ADD COLUMN `receiptFooter` VARCHAR(255) NULL,
  ADD COLUMN `showStoreContactOnReceipt` BOOLEAN NOT NULL DEFAULT true;
