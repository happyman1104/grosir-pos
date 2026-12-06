import type { LoyaltyEntryType, PromoDiscountType } from "./enums";

export interface PromoVoucherDTO {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discountType: PromoDiscountType;
  discountValue: string;
  maxDiscountAmount: string | null;
  minOrderAmount: string;
  usageLimit: number | null;
  usedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  startsAtJakarta: string | null;
  endsAtJakarta: string | null;
  isPublic: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface PublicPromoVoucherDTO {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discountType: PromoDiscountType;
  discountValue: string;
  maxDiscountAmount: string | null;
  minOrderAmount: string;
  remainingQuota: number | null;
  endsAtJakarta: string | null;
}

export interface VoucherValidationResultDTO {
  valid: boolean;
  voucher: PublicPromoVoucherDTO | null;
  discountAmount: string;
  message: string;
}

export interface LoyaltyConfigDTO {
  loyaltyEnabled: boolean;
  loyaltyEarnRateAmount: string;
  loyaltyPointValue: string;
}

export interface LoyaltyLedgerItemDTO {
  id: string;
  entryType: LoyaltyEntryType;
  pointsDelta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string | null;
  notes: string | null;
  createdAt: string;
  createdAtJakarta: string;
}

export interface ConsumerTenantLoyaltyDTO {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  loyaltyEnabled: boolean;
  loyaltyEarnRateAmount: string;
  loyaltyPointValue: string;
  pointsBalance: number;
  estimatedValueRupiah: string;
}

export interface ConsumerFavoriteProductDTO {
  productId: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  sku: string;
  name: string;
  category: string;
  imageUrl: string | null;
  baseUnit: string;
  baseSellPrice: string;
  createdAt: string;
}
