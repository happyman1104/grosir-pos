import type { PurchaseOrderStatus, StockTransferStatus } from "./enums";

export interface StockTransferItemDTO {
  id: string;
  productId: string;
  productUnitId: string | null;
  productNameSnapshot: string;
  skuSnapshot: string;
  baseUnitSnapshot: string;
  unitNameSnapshot: string;
  factorToBaseSnapshot: string;
  sentQty: string;
  sentQtyBase: string;
  receivedQty: string;
  receivedQtyBase: string;
  unitCostSnapshot: string;
  discrepancyNotes: string | null;
}

export interface StockTransferDTO {
  id: string;
  transferNumber: string;
  sourceStoreId: string;
  sourceStoreCode: string;
  sourceStoreName: string;
  targetStoreId: string;
  targetStoreCode: string;
  targetStoreName: string;
  status: StockTransferStatus;
  notes: string | null;
  cancelReason: string | null;
  dispatchedByName: string;
  dispatchedAt: string;
  dispatchedAtJakarta: string;
  receivedByName: string | null;
  receivedAt: string | null;
  receivedAtJakarta: string | null;
  itemCount: number;
  totalEstimatedValue: string;
  items: StockTransferItemDTO[];
}

export interface SupplierDTO {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  phoneWhatsapp: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  purchaseOrderCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderItemDTO {
  id: string;
  productId: string;
  productUnitId: string | null;
  productNameSnapshot: string;
  skuSnapshot: string;
  baseUnitSnapshot: string;
  unitNameSnapshot: string;
  factorToBaseSnapshot: string;
  orderedQty: string;
  orderedQtyBase: string;
  receivedQty: string;
  receivedQtyBase: string;
  remainingQty: string;
  unitCost: string;
  unitCostBase: string;
  lineTotal: string;
}

export interface PurchaseOrderDTO {
  id: string;
  poNumber: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  supplierPhone: string | null;
  status: PurchaseOrderStatus;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  grandTotal: string;
  notes: string | null;
  cancelReason: string | null;
  orderedAt: string | null;
  orderedAtJakarta: string | null;
  receivedAt: string | null;
  receivedAtJakarta: string | null;
  createdByName: string;
  receivedByName: string | null;
  createdAt: string;
  createdAtJakarta: string;
  itemCount: number;
  items: PurchaseOrderItemDTO[];
}
