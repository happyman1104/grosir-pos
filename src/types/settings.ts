import type { BusinessType, StockPolicy, TenantRole } from "./enums";

export interface TenantProfileDTO {
  id: string;
  name: string;
  slug: string;
  businessType: BusinessType;
  stockPolicy: StockPolicy;
  tagline: string | null;
  ownerName: string | null;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  operatingHours: string | null;
  receiptFooter: string | null;
  showStoreContactOnReceipt: boolean;
  taxEnabled: boolean;
  taxRatePct: string;
  cashierMaxDiscountPct: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoreManagementDTO {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  isMain: boolean;
  isActive: boolean;
  isOnlineEnabled: boolean;
  onlineDeliveryEnabled: boolean;
  onlinePickupEnabled: boolean;
  deliveryFee: string;
  deliveryFeePerKm: string;
  maxDeliveryRadiusKm: string | null;
  minOrderAmount: string;
  freeDeliveryMinAmount: string | null;
  onlineWhatsapp: string | null;
  onlinePaymentNotes: string | null;
  deviceCount: number;
  staffCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMemberDTO {
  memberId: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: TenantRole;
  defaultStoreId: string | null;
  defaultStoreCode: string | null;
  defaultStoreName: string | null;
  isActive: boolean;
  userIsActive: boolean;
  hasSupervisorPin: boolean;
  createdAt: string;
  updatedAt: string;
}
