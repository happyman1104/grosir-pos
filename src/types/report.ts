import type { PaymentMethod, SaleChannel, SaleStatus } from "./enums";

export type ReportScope = "CURRENT_STORE" | "ALL_STORES";
export type DeadStockDaysOption = 30 | 60 | 90;

export interface ReportSummaryDTO {
  totalTransactions: number;
  completedTransactions: number;
  voidedTransactions: number;
  totalLineItems: number;
  grossSales: string;
  totalDiscounts: string;
  taxTotal?: string;
  returnsTotal?: string;
  deliveryFeeTotal?: string;
  netRevenue: string;
  estimatedCogs: string;
  grossProfit: string;
  grossMarginPct: string;
  averageOrderValue: string;
  shortageSalesCount: number;
}

export interface ChannelBreakdownDTO {
  channel: SaleChannel;
  transactionCount: number;
  netRevenue: string;
  estimatedCogs: string;
  grossProfit: string;
  marginPct: string;
  revenuePct: string;
}

export interface PaymentMethodBreakdownDTO {
  method: PaymentMethod;
  transactionCount: number;
  totalAmount: string;
  refundAmount?: string;
  percentage: string;
}

export interface DailySalesPointDTO {
  date: string;
  dateLabel: string;
  transactions: number;
  revenue: string;
  cogs: string;
  profit: string;
  marginPct: string;
}

export interface TopProductReportDTO {
  productId: string;
  sku: string;
  name: string;
  baseUnit: string;
  qtyBaseSold: string;
  transactionsCount: number;
  revenue: string;
  cogs: string;
  profit: string;
  marginPct: string;
}

export interface CashierPerformanceDTO {
  cashierUserId: string;
  cashierName: string;
  completedTransactions: number;
  voidedTransactions: number;
  netRevenue: string;
  estimatedProfit: string;
}

export interface ReportTransactionRowDTO {
  id: string;
  receiptNumber: string;
  soldAt: string;
  soldAtJakarta: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  cashierName: string;
  customerName: string | null;
  channel?: SaleChannel;
  status: SaleStatus;
  paymentMethods: PaymentMethod[];
  itemCount: number;
  subtotal: string;
  discountTotal: string;
  grandTotal: string;
  cogs: string;
  profit: string;
  hasStockShortage: boolean;
}

export interface SalesReportDTO {
  meta: {
    tenantName: string;
    scope: ReportScope;
    storeCode: string | null;
    storeName: string;
    startDate: string;
    endDate: string;
    generatedAtJakarta: string;
  };
  summary: ReportSummaryDTO;
  channelBreakdown?: ChannelBreakdownDTO[];
  paymentBreakdown: PaymentMethodBreakdownDTO[];
  dailySeries: DailySalesPointDTO[];
  topProducts: TopProductReportDTO[];
  cashierPerformance: CashierPerformanceDTO[];
  transactions: ReportTransactionRowDTO[];
  transactionsTruncated?: boolean;
  transactionsTotal?: number;
}

export interface InventoryReportSummaryDTO {
  totalActiveProducts: number;
  productsWithStockCount: number;
  totalPositiveStockValue: string;
  totalFreeStockValue: string;
  totalReservedStockValue: string;
  lowStockCount: number;
  shortageCount: number;
  deadStockCount: number;
  deadStockValue: string;
}

export interface InventoryCategoryValuationDTO {
  category: string;
  productCount: number;
  totalQtyBase: string;
  stockValue: string;
  freeStockValue: string;
  reservedStockValue: string;
  deadStockCount: number;
  deadStockValue: string;
  valuePct: string;
}

export interface InventoryProductValuationRowDTO {
  productId: string;
  sku: string;
  name: string;
  category: string;
  baseUnit: string;
  costPrice: string;
  baseSellPrice: string;
  minStockAlert: string;
  qtyOnHand: string;
  reservedQty: string;
  availableQty: string;
  stockValue: string;
  freeStockValue: string;
  reservedStockValue: string;
  isLowStock: boolean;
  isShortage: boolean;
  lastSoldAt: string | null;
  lastSoldAtJakarta: string | null;
  daysSinceLastSale: number | null;
  isDeadStock: boolean;
}

export interface InventoryReportDTO {
  meta: {
    tenantName: string;
    scope: ReportScope;
    storeCode: string | null;
    storeName: string;
    deadStockDays: DeadStockDaysOption;
    generatedAtJakarta: string;
  };
  summary: InventoryReportSummaryDTO;
  byCategory: InventoryCategoryValuationDTO[];
  lowStockItems: InventoryProductValuationRowDTO[];
  deadStockItems: InventoryProductValuationRowDTO[];
  products: InventoryProductValuationRowDTO[];
}
