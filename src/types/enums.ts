export const TENANT_ROLES = [
  "OWNER",
  "ADMIN",
  "CASHIER",
  "STOCK_KEEPER",
] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];

export const BUSINESS_TYPES = ["KELONTONG", "GROSIR", "HYBRID"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const STOCK_POLICIES = [
  "ALLOW_NEGATIVE_WITH_FLAG",
  "STRICT_STOCK",
] as const;
export type StockPolicy = (typeof STOCK_POLICIES)[number];

export const STOCK_MOVEMENT_TYPES = [
  "OPENING_STOCK",
  "PURCHASE_IN",
  "SALE",
  "SALE_RETURN",
  "PURCHASE_RETURN",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "DAMAGE",
  "TRANSFER_OUT",
  "TRANSFER_IN",
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_OPNAME_STATUSES = [
  "DRAFT",
  "COMPLETED",
  "CANCELLED",
] as const;
export type StockOpnameStatus = (typeof STOCK_OPNAME_STATUSES)[number];

export const STOCK_TRANSFER_STATUSES = [
  "IN_TRANSIT",
  "RECEIVED",
  "PARTIAL_RECEIVED",
  "CANCELLED",
] as const;
export type StockTransferStatus = (typeof STOCK_TRANSFER_STATUSES)[number];

export const PURCHASE_ORDER_STATUSES = [
  "DRAFT",
  "ORDERED",
  "PARTIAL_RECEIVED",
  "RECEIVED",
  "CANCELLED",
] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const PROMO_DISCOUNT_TYPES = [
  "PERCENT",
  "FIXED",
  "FREE_DELIVERY",
] as const;
export type PromoDiscountType = (typeof PROMO_DISCOUNT_TYPES)[number];

export const LOYALTY_ENTRY_TYPES = [
  "EARN",
  "REDEEM",
  "REVERSAL",
  "ADJUSTMENT",
] as const;
export type LoyaltyEntryType = (typeof LOYALTY_ENTRY_TYPES)[number];

export const PAYMENT_PROVIDERS = ["MOCK", "MIDTRANS"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const DIGITAL_PAYMENT_CHANNELS = [
  "QRIS",
  "VA_BCA",
  "VA_BRI",
  "VA_BNI",
  "VA_MANDIRI",
] as const;
export type DigitalPaymentChannel = (typeof DIGITAL_PAYMENT_CHANNELS)[number];

export const PAYMENT_TX_STATUSES = [
  "PENDING",
  "PAID",
  "EXPIRED",
  "FAILED",
  "CANCELLED",
] as const;
export type PaymentTxStatus = (typeof PAYMENT_TX_STATUSES)[number];

export const SALE_STATUSES = ["COMPLETED", "VOIDED", "PARTIAL_RETURN"] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

export const SALE_CHANNELS = ["POS", "ONLINE"] as const;
export type SaleChannel = (typeof SALE_CHANNELS)[number];

export const ONLINE_ORDER_STATUSES = [
  "NEW",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "CANCELLED",
] as const;
export type OnlineOrderStatus = (typeof ONLINE_ORDER_STATUSES)[number];

export const FULFILLMENT_TYPES = ["DELIVERY", "PICKUP"] as const;
export type FulfillmentType = (typeof FULFILLMENT_TYPES)[number];

export const ONLINE_PAYMENT_STATUSES = ["UNPAID", "PAID"] as const;
export type OnlinePaymentStatus = (typeof ONLINE_PAYMENT_STATUSES)[number];

export const PAYMENT_STATUSES = ["PAID", "PARTIAL", "UNPAID"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ["CASH", "TRANSFER", "QRIS"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const WALLET_TX_TYPES = [
  "TOPUP",
  "FEATURE_CHARGE",
  "REFUND",
  "BONUS_CREDIT",
] as const;
export type WalletTxType = (typeof WALLET_TX_TYPES)[number];

export const SYNC_STATUSES = [
  "PENDING",
  "IN_FLIGHT",
  "RETRY",
  "ACK",
  "NEEDS_REVIEW",
] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];
