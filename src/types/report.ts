import type { PaymentMethod, SaleStatus } from "./enums";

export type ReportScope = "CURRENT_STORE" | "ALL_STORES";

export interface ReportSummaryDTO {
  totalTransactions: number;
  completedTransactions: number;
  voidedTransactions: number;
  totalLineItems: number;
  grossSales: string;
  totalDiscounts: string;
  returnsTotal?: string;
  deliveryFeeTotal?: string;
  netRevenue: string;
  estimatedCogs: string;
  grossProfit: string;
  grossMarginPct: string;
  averageOrderValue: string;
  shortageSalesCount: number;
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
  paymentBreakdown: PaymentMethodBreakdownDTO[];
  dailySeries: DailySalesPointDTO[];
  topProducts: TopProductReportDTO[];
  cashierPerformance: CashierPerformanceDTO[];
  transactions: ReportTransactionRowDTO[];
  transactionsTruncated?: boolean;
  transactionsTotal?: number;
}
