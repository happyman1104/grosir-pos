import type { OfflinePriceDriftInfo } from "@/features/sync/price-drift";
import type { CustomerDTO } from "./customer";
import type { ProductCatalogItemDTO } from "./inventory";
import type { SaleDTO } from "./pos";

export type SyncPullMode = "FULL_BOOTSTRAP" | "DELTA";

export interface SyncPullResponseDTO {
  mode: SyncPullMode;
  tenantId: string;
  storeId: string;
  storeCode: string;
  cursor: string;
  latestCursor: string;
  hasMore: boolean;
  changedCount: number;
  serverTimeUtc: string;
  products: ProductCatalogItemDTO[];
  customers: CustomerDTO[];
  deletedProductIds: string[];
  deletedCustomerIds: string[];
}

export type SyncPushItemStatus =
  | "ACK"
  | "DUPLICATE"
  | "NEEDS_REVIEW"
  | "REJECTED";

export interface SyncPushResultItemDTO {
  operationId: string;
  status: SyncPushItemStatus;
  receiptNumber?: string;
  sale?: SaleDTO;
  priceDrift?: OfflinePriceDriftInfo | null;
  errorCode?: string;
  errorMessage?: string;
}

export interface SyncPushResponseDTO {
  processedCount: number;
  acceptedCount: number;
  rejectedCount: number;
  serverTimeUtc: string;
  results: SyncPushResultItemDTO[];
}
