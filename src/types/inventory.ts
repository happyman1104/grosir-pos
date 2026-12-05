import type { StockMovementType, StockOpnameStatus } from "./enums";

export interface ProductUnitDTO {
  id: string;
  productId: string;
  unitName: string;
  barcode: string | null;
  factorToBase: string;
  sellPrice: string;
  isBaseUnit: boolean;
  isDefaultSaleUnit: boolean;
  isActive: boolean;
}

export interface ProductPriceTierDTO {
  id: string;
  storeId: string | null;
  productId: string;
  productUnitId: string | null;
  minQty: string;
  maxQty: string | null;
  price: string;
  tierLabel: string | null;
  isActive: boolean;
}

export interface StoreStockBalanceDTO {
  id: string;
  storeId: string;
  productId: string;
  qtyOnHand: string;
  reservedQty: string;
  hasShortage: boolean;
  version: number;
  updatedAt: string;
}

export interface ProductCatalogItemDTO {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  description: string | null;
  imageUrl: string | null;
  isOnlineVisible: boolean;
  baseUnit: string;
  isWeighable: boolean;
  costPrice: string;
  baseSellPrice: string;
  minStockAlert: string;
  isActive: boolean;
  version: number;
  updatedAt: string;
  units: ProductUnitDTO[];
  priceTiers: ProductPriceTierDTO[];
  stockBalance: StoreStockBalanceDTO | null;
}

export interface StockMovementDTO {
  id: string;
  storeId: string;
  productId: string;
  productName: string;
  productSku: string;
  baseUnit: string;
  movementType: StockMovementType;
  qtyDeltaBase: string;
  qtyBeforeBase: string | null;
  qtyAfterBase: string | null;
  unitCost: string | null;
  referenceType: string;
  referenceId: string | null;
  notes: string | null;
  actorName: string | null;
  deviceCode: string | null;
  occurredAt: string;
  occurredAtJakarta: string;
}

export interface StockOpnameItemDTO {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productCategory: string;
  baseUnit: string;
  isWeighable: boolean;
  systemQtyBase: string;
  countedQtyBase: string;
  varianceQtyBase: string;
  unitCostSnapshot: string;
  varianceValue: string;
  notes: string | null;
}

export interface StockOpnameDTO {
  id: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  opnameNumber: string;
  status: StockOpnameStatus;
  notes: string | null;
  createdByUserId: string;
  createdByName: string;
  completedByUserId: string | null;
  completedByName: string | null;
  completedAt: string | null;
  completedAtJakarta: string | null;
  createdAt: string;
  createdAtJakarta: string;
  updatedAt: string;
  itemCount: number;
  changedItemCount: number;
  totalPositiveVarianceQty: string;
  totalNegativeVarianceQty: string;
  totalVarianceValue: string;
  items: StockOpnameItemDTO[];
}

export interface ProductExcelImportRowResult {
  rowNumber: number;
  action: "CREATE" | "UPDATE" | "ERROR";
  sku: string;
  name: string;
  category: string;
  baseUnit: string;
  costPrice: string;
  baseSellPrice: string;
  initialStockQty: string;
  errors: string[];
}

export interface ProductExcelImportSummaryDTO {
  mode: "preview" | "commit";
  totalRows: number;
  createCount: number;
  updateCount: number;
  errorCount: number;
  createdCount?: number;
  updatedCount?: number;
  rows: ProductExcelImportRowResult[];
}
