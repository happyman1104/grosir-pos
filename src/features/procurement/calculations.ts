import Decimal from "decimal.js";
import type { PurchaseOrderStatus, StockTransferStatus } from "@/types/enums";

export interface PurchaseOrderLineCalcInput {
  orderedQty: string | Decimal;
  factorToBase: string | Decimal;
  unitCost: string | Decimal;
}

export interface PurchaseOrderTotalsResult {
  subtotal: Decimal;
  discountTotal: Decimal;
  taxTotal: Decimal;
  grandTotal: Decimal;
  lineTotals: Decimal[];
}

/**
 * Menghitung harga modal per satuan dasar (baseUnit) dari harga beli satuan PO.
 * Contoh: 1 Dus (isi 40 Pcs) dibeli Rp 120.000 -> unitCostBase = Rp 3.000 / Pcs.
 */
export function computeBaseUnitCostFromPurchaseUnit(
  unitCost: string | Decimal,
  factorToBase: string | Decimal,
): Decimal {
  const cost = new Decimal(unitCost);
  const factor = new Decimal(factorToBase);
  if (cost.isNegative() || factor.lte(0)) {
    throw new Error("Harga beli tidak boleh negatif dan faktor konversi harus > 0.");
  }
  return cost.div(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Menghitung total dokumen Purchase Order (PO) menggunakan decimal.js.
 */
export function calculatePurchaseOrderTotals(params: {
  items: PurchaseOrderLineCalcInput[];
  discountTotal?: string | Decimal;
  taxTotal?: string | Decimal;
}): PurchaseOrderTotalsResult {
  const lineTotals = params.items.map((item) => {
    const qty = new Decimal(item.orderedQty);
    const unitCost = new Decimal(item.unitCost);
    return qty.mul(unitCost).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  });

  const subtotal = lineTotals
    .reduce((acc, val) => acc.plus(val), new Decimal(0))
    .toDecimalPlaces(2);
  const rawDiscount = new Decimal(params.discountTotal ?? 0).toDecimalPlaces(2);
  const discountTotal = Decimal.min(subtotal, Decimal.max(new Decimal(0), rawDiscount));
  const taxTotal = Decimal.max(
    new Decimal(0),
    new Decimal(params.taxTotal ?? 0).toDecimalPlaces(2),
  );
  const grandTotal = Decimal.max(
    new Decimal(0),
    subtotal.minus(discountTotal).plus(taxTotal),
  ).toDecimalPlaces(2);

  return {
    subtotal,
    discountTotal,
    taxTotal,
    grandTotal,
    lineTotals,
  };
}

/**
 * Menentukan status penerimaan Transfer Stok 2 Tahap berdasarkan perbandingan qty diterima vs dikirim.
 */
export function resolveTransferReceiveStatus(
  items: Array<{ sentQty: string | Decimal; receivedQty: string | Decimal }>,
): Extract<StockTransferStatus, "RECEIVED" | "PARTIAL_RECEIVED"> {
  const allFull = items.every((item) =>
    new Decimal(item.receivedQty).gte(new Decimal(item.sentQty)),
  );
  return allFull ? "RECEIVED" : "PARTIAL_RECEIVED";
}

/**
 * Menentukan status penerimaan Purchase Order (PO) berdasarkan perbandingan akumulasi qty diterima vs dipesan.
 */
export function resolvePurchaseReceiveStatus(
  items: Array<{ orderedQty: string | Decimal; totalReceivedQty: string | Decimal }>,
): Extract<PurchaseOrderStatus, "RECEIVED" | "PARTIAL_RECEIVED"> {
  const allFull = items.every((item) =>
    new Decimal(item.totalReceivedQty).gte(new Decimal(item.orderedQty)),
  );
  return allFull ? "RECEIVED" : "PARTIAL_RECEIVED";
}
