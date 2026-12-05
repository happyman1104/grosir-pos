import type { TenantRole } from "./enums";

export interface SessionPayload {
  userId: string;
  tenantId: string;
  storeId: string;
  deviceId: string | null;
  role: TenantRole;
  tokenVersion?: number;
}

export interface SafeStoreInfo {
  id: string;
  code: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  isMain: boolean;
  isOnlineEnabled?: boolean;
}

export interface SafeTenantMembership {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  role: TenantRole;
  defaultStoreId: string | null;
  stores: SafeStoreInfo[];
}

export interface SafeDeviceInfo {
  id: string;
  storeId: string;
  deviceCode: string;
  deviceName: string;
  lastSeenAt: string | null;
  isActive: boolean;
}

export interface VerifiedAuthContext {
  user: {
    id: string;
    email: string;
    fullName: string;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    businessType: string;
    stockPolicy: string;
    tagline?: string | null;
    phone?: string | null;
    address?: string | null;
    receiptFooter?: string | null;
    showStoreContactOnReceipt?: boolean;
    taxEnabled?: boolean;
    taxRatePct?: string;
    cashierMaxDiscountPct?: string;
  };
  store: SafeStoreInfo;
  device: SafeDeviceInfo | null;
  role: TenantRole;
  hasSupervisorPin?: boolean;
  canSwitchStore: boolean;
  availableStores: SafeStoreInfo[];
  memberships: SafeTenantMembership[];
}
