import type { PaymentMethod, SaleStatus } from "./enums";

export interface CustomerDTO {
  id: string;
  code: string;
  name: string;
  phoneWhatsapp: string | null;
  address: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  totalTransactions: number;
  totalSpent: string;
  lastPurchaseAt: string | null;
  lastPurchaseAtJakarta: string | null;
}

export interface CustomerPurchaseHistoryItemDTO {
  id: string;
  receiptNumber: string;
  storeCode: string;
  storeName: string;
  cashierName: string;
  status: SaleStatus;
  grandTotal: string;
  itemCount: number;
  paymentMethods: PaymentMethod[];
  soldAt: string;
  soldAtJakarta: string;
}

export interface CustomerDetailDTO extends CustomerDTO {
  recentSales: CustomerPurchaseHistoryItemDTO[];
}
