-- DropForeignKey
ALTER TABLE `payment_allocations` DROP FOREIGN KEY `payment_allocations_tenantId_fkey`;
ALTER TABLE `payment_allocations` DROP FOREIGN KEY `payment_allocations_storeId_fkey`;
ALTER TABLE `payment_allocations` DROP FOREIGN KEY `payment_allocations_customerPaymentId_fkey`;
ALTER TABLE `payment_allocations` DROP FOREIGN KEY `payment_allocations_saleId_fkey`;

-- DropForeignKey
ALTER TABLE `customer_payments` DROP FOREIGN KEY `customer_payments_tenantId_fkey`;
ALTER TABLE `customer_payments` DROP FOREIGN KEY `customer_payments_storeId_fkey`;
ALTER TABLE `customer_payments` DROP FOREIGN KEY `customer_payments_customerId_fkey`;
ALTER TABLE `customer_payments` DROP FOREIGN KEY `customer_payments_receivedByUserId_fkey`;
ALTER TABLE `customer_payments` DROP FOREIGN KEY `customer_payments_deviceId_fkey`;

-- DropForeignKey
ALTER TABLE `customer_ledger_entries` DROP FOREIGN KEY `customer_ledger_entries_tenantId_fkey`;
ALTER TABLE `customer_ledger_entries` DROP FOREIGN KEY `customer_ledger_entries_storeId_fkey`;
ALTER TABLE `customer_ledger_entries` DROP FOREIGN KEY `customer_ledger_entries_customerId_fkey`;

-- DropTable
DROP TABLE `payment_allocations`;
DROP TABLE `customer_payments`;
DROP TABLE `customer_ledger_entries`;

-- AlterTable
ALTER TABLE `customers` DROP COLUMN `creditLimit`,
    DROP COLUMN `currentDebt`;

-- AlterTable
ALTER TABLE `sales` DROP COLUMN `kasbonTotal`;
