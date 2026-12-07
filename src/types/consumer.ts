export interface ConsumerSessionPayload {
  consumerId: string;
  tokenVersion?: number;
}

export interface ConsumerAddressDTO {
  id: string;
  label: string;
  recipientName: string;
  recipientPhone: string;
  fullAddress: string;
  latitude: string | null;
  longitude: string | null;
  notes: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConsumerProfileDTO {
  id: string;
  phone: string;
  fullName: string;
  email: string | null;
  createdAt: string;
  addresses: ConsumerAddressDTO[];
}

export interface VerifiedConsumerContext {
  id: string;
  phone: string;
  fullName: string;
  email: string | null;
  activeOrdersCount: number;
  addresses: ConsumerAddressDTO[];
}

export type ConsumerOrderFilter = "ACTIVE" | "COMPLETED" | "CANCELLED" | "ALL";

export interface ReorderItemDTO {
  productId: string;
  productUnitId: string | null;
  qty: string;
  productName: string;
}

export interface ReorderPayloadDTO {
  tenantSlug: string;
  storeId: string;
  sourceOrderNumber: string;
  items: ReorderItemDTO[];
}
