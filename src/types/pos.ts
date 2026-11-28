import type { PaymentMethod, PaymentStatus, SaleStatus } from "./enums";

export interface SaleItemDTO {
  id: string;
  productId: string;
  productUnitId: string | null;
  productNameSnapshot: string;
  skuSnapshot: string;
  unitNameSnapshot: string;
  factorToBaseSnapshot: string;
  qty: string;
  qtyBase: string;
  unitPriceSnapshot: string;
  costPriceSnapshot: string;
  discountAmount: string;
  lineTotal: string;
}

export interface SalePaymentDTO {
  id: string;
  paymentMethod: PaymentMethod;
  amount: string;
  referenceNo: string | null;
  paidAt: string;
  paidAtJakarta: string;
}

export interface SaleDTO {
  id: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  deviceId: string;
  deviceCode: string;
  deviceName: string;
  cashierUserId: string;
  cashierName: string;
  customerId: string | null;
  customerName: string | null;
  receiptNumber: string;
  status: SaleStatus;
  paymentStatus: PaymentStatus;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  grandTotal: string;
  paidTotal: string;
  changeTotal: string;
  hasStockShortage: boolean;
  notes: string | null;
  soldAt: string;
  soldAtJakarta: string;
  items: SaleItemDTO[];
  payments: SalePaymentDTO[];
}

export interface TodaySalesSummaryDTO {
  totalTransactions: number;
  completedTransactions: number;
  voidedTransactions: number;
  grossRevenue: string;
  cashReceived: string;
  nonCashReceived: string;
  shortageSalesCount: number;
}
