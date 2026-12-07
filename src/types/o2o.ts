import type {
  BusinessType,
  DigitalPaymentChannel,
  FulfillmentType,
  OnlineOrderStatus,
  OnlinePaymentStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentTxStatus,
} from "@/types/enums";
import type { LoyaltyConfigDTO, PublicPromoVoucherDTO } from "@/types/loyalty";

export interface PublicStoreOptionDTO {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  isMain: boolean;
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
}

export interface PublicProductUnitDTO {
  id: string;
  unitName: string;
  factorToBase: string;
  sellPrice: string;
  isBaseUnit: boolean;
  isDefaultSaleUnit: boolean;
}

export interface PublicProductPriceTierDTO {
  id: string;
  productUnitId: string | null;
  storeId: string | null;
  minQty: string;
  maxQty: string | null;
  price: string;
  tierLabel: string | null;
  isActive: boolean;
}

export interface PublicProductDTO {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string | null;
  imageUrl: string | null;
  baseUnit: string;
  isWeighable: boolean;
  availableQtyBase: string;
  inStock: boolean;
  units: PublicProductUnitDTO[];
  priceTiers: PublicProductPriceTierDTO[];
}

export interface OrderReviewDTO {
  id: string;
  rating: number;
  comment: string | null;
  reviewerName: string;
  createdAt: string;
  createdAtJakarta: string;
}

export interface StoreRatingSummaryDTO {
  averageRating: number;
  reviewCount: number;
}

export interface PaymentTransactionDTO {
  id: string;
  provider: PaymentProvider;
  channel: DigitalPaymentChannel;
  externalOrderId: string;
  providerTransactionId: string | null;
  grossAmount: string;
  status: PaymentTxStatus;
  qrString: string | null;
  vaNumber: string | null;
  bankCode: string | null;
  paymentUrl: string | null;
  expiresAt: string;
  expiresAtJakarta: string;
  paidAtJakarta: string | null;
  canSimulateDev?: boolean;
}

export interface PublicStorefrontResponseDTO {
  tenant: {
    id: string;
    name: string;
    slug: string;
    businessType: BusinessType;
    tagline: string | null;
    city: string | null;
    address: string | null;
    phone: string | null;
    operatingHours: string | null;
  };
  stores: PublicStoreOptionDTO[];
  activeStore: PublicStoreOptionDTO;
  categories: string[];
  products: PublicProductDTO[];
  publicVouchers?: PublicPromoVoucherDTO[];
  loyaltyConfig?: LoyaltyConfigDTO;
  ratingSummary?: StoreRatingSummaryDTO;
}

export interface OnlineOrderItemDTO {
  id: string;
  productId: string;
  productUnitId: string | null;
  productName: string;
  sku: string;
  unitName: string;
  factorToBase: string;
  qty: string;
  qtyBase: string;
  regularUnitPrice: string;
  unitPrice: string;
  appliedTierLabel: string | null;
  lineTotal: string;
}

export interface OnlineOrderDTO {
  id: string;
  orderNumber: string;
  publicToken?: string;
  status: OnlineOrderStatus;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  paymentChannel?: DigitalPaymentChannel | null;
  paymentStatus: OnlinePaymentStatus;
  paymentReference: string | null;
  paymentExpiresAt?: string | null;
  paymentExpiresAtJakarta?: string | null;
  activePayment?: PaymentTransactionDTO | null;
  storeId: string;
  storeCode: string;
  storeName: string;
  storeAddress: string | null;
  storeWhatsapp: string | null;
  storePaymentNotes: string | null;
  tenantName: string;
  tenantSlug: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string | null;
  deliveryLatitude?: string | null;
  deliveryLongitude?: string | null;
  deliveryDistanceKm?: string | null;
  deliveryNotes: string | null;
  deliverySlotLabel?: string | null;
  deliveryProofUrl?: string | null;
  deliveryProofAtJakarta?: string | null;
  review?: OrderReviewDTO | null;
  subtotal: string;
  wholesaleSavings: string;
  voucherCode?: string | null;
  voucherDiscount?: string;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscount?: string;
  loyaltyPointsEarned?: number;
  deliveryFee: string;
  grandTotal: string;
  stockReserved: boolean;
  canConsumerCancel?: boolean;
  cancelReason: string | null;
  handledByName: string | null;
  linkedSaleId: string | null;
  linkedReceiptNumber: string | null;
  createdAt: string;
  createdAtJakarta: string;
  confirmedAtJakarta: string | null;
  preparedAtJakarta: string | null;
  dispatchedAtJakarta: string | null;
  completedAtJakarta: string | null;
  cancelledAtJakarta: string | null;
  items: OnlineOrderItemDTO[];
}

export interface OnlineOrderListStatsDTO {
  newCount: number;
  inProgressCount: number;
  readyOrDeliveryCount: number;
  completedCount: number;
  cancelledCount: number;
}

export interface PublicShopDirectoryStoreDTO {
  id: string;
  code: string;
  name: string;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  onlineDeliveryEnabled: boolean;
  onlinePickupEnabled: boolean;
  deliveryFee: string;
  deliveryFeePerKm: string;
  maxDeliveryRadiusKm: string | null;
  minOrderAmount: string;
  freeDeliveryMinAmount: string | null;
}

export interface PublicShopDirectoryItemDTO {
  id: string;
  name: string;
  slug: string;
  businessType: BusinessType;
  tagline: string | null;
  city: string | null;
  operatingHours: string | null;
  productCount: number;
  lowestDeliveryFee: string | null;
  lowestFreeDeliveryMin: string | null;
  hasDelivery: boolean;
  hasPickup: boolean;
  onlineStores: PublicShopDirectoryStoreDTO[];
}

export interface PublicShopDirectoryResponseDTO {
  cities: string[];
  shops: PublicShopDirectoryItemDTO[];
}
