export const TENANT_BUSINESS_TYPES = ["KELONTONG", "GROSIR", "HYBRID"] as const;
export type TenantBusinessType = (typeof TENANT_BUSINESS_TYPES)[number];

export const TENANT_STOCK_POLICIES = [
  "ALLOW_NEGATIVE_WITH_FLAG",
  "STRICT_STOCK",
] as const;
export type TenantStockPolicy = (typeof TENANT_STOCK_POLICIES)[number];

export const MEMBER_ROLES = [
  "OWNER",
  "ADMIN",
  "CASHIER",
  "STOCK_KEEPER",
] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const STOCK_MOVEMENT_TYPES = [
  "OPENING_STOCK",
  "PURCHASE_IN",
  "SALE",
  "SALE_RETURN",
  "PURCHASE_RETURN",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "DAMAGE",
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const SALE_STATUSES = ["COMPLETED", "VOIDED", "PARTIAL_RETURN"] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

export const SALE_PAYMENT_STATUSES = ["PAID", "PARTIAL", "UNPAID"] as const;
export type SalePaymentStatus = (typeof SALE_PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ["CASH", "TRANSFER", "QRIS"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const WALLET_TRANSACTION_TYPES = [
  "TOPUP",
  "FEATURE_CHARGE",
  "REFUND",
  "BONUS_CREDIT",
] as const;
export type WalletTransactionType = (typeof WALLET_TRANSACTION_TYPES)[number];

export const SAAS_FEATURE_CODES = [
  "WA_RECEIPT",
  "WA_REMINDER",
  "WA_DAILY_DIGEST",
  "AI_INVOICE_OCR",
  "AI_STOCK_PREDICTION",
] as const;
export type SaasFeatureCode = (typeof SAAS_FEATURE_CODES)[number];

export const SYNC_RECEIPT_STATUSES = [
  "PROCESSED",
  "NEEDS_REVIEW",
  "REJECTED",
] as const;
export type SyncReceiptStatus = (typeof SYNC_RECEIPT_STATUSES)[number];
