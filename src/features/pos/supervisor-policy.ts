import Decimal from "decimal.js";
import type { TenantRole } from "@/types/enums";

export const SUPERVISOR_PIN_SCOPES = ["DISCOUNT", "VOID", "RETURN"] as const;
export type SupervisorPinScope = (typeof SUPERVISOR_PIN_SCOPES)[number];

/**
 * Menghitung PPN Eksklusif di atas subtotal setelah diskon transaksi.
 * Mengembalikan 0 jika pajak tidak aktif atau tarif <= 0.
 */
export function calculateExclusiveTax(params: {
  subtotal: Decimal.Value;
  orderDiscount?: Decimal.Value;
  taxEnabled: boolean;
  taxRatePct: Decimal.Value;
}): Decimal {
  if (!params.taxEnabled) {
    return new Decimal(0);
  }

  const rate = new Decimal(params.taxRatePct || "0");
  if (rate.lte(0)) {
    return new Decimal(0);
  }

  const subtotal = new Decimal(params.subtotal || "0");
  const discount = new Decimal(params.orderDiscount || "0");
  const taxableBase = Decimal.max(new Decimal(0), subtotal.minus(discount));

  return taxableBase
    .mul(rate)
    .div(100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export interface CashierDiscountCheckResult {
  needsApproval: boolean;
  totalDiscount: Decimal;
  discountPct: Decimal;
  maxAllowedPct: Decimal;
}

/**
 * Mengevaluasi apakah total diskon (diskon item + diskon transaksi)
 * oleh kasir melampaui kebijakan cashierMaxDiscountPct toko sehingga
 * membutuhkan otorisasi PIN Supervisor (OWNER/ADMIN).
 */
export function checkCashierDiscountNeedsApproval(params: {
  role: TenantRole;
  grossSubtotal: Decimal.Value;
  itemDiscountTotal: Decimal.Value;
  orderDiscount: Decimal.Value;
  cashierMaxDiscountPct: Decimal.Value;
}): CashierDiscountCheckResult {
  const gross = new Decimal(params.grossSubtotal || "0");
  const itemDisc = Decimal.max(
    new Decimal(0),
    new Decimal(params.itemDiscountTotal || "0"),
  );
  const orderDisc = Decimal.max(
    new Decimal(0),
    new Decimal(params.orderDiscount || "0"),
  );
  const totalDiscount = itemDisc.plus(orderDisc).toDecimalPlaces(2);
  const maxAllowedPct = Decimal.max(
    new Decimal(0),
    new Decimal(params.cashierMaxDiscountPct || "0"),
  ).toDecimalPlaces(2);

  if (params.role === "OWNER" || params.role === "ADMIN") {
    return {
      needsApproval: false,
      totalDiscount,
      discountPct: new Decimal(0),
      maxAllowedPct,
    };
  }

  if (totalDiscount.lte(0)) {
    return {
      needsApproval: false,
      totalDiscount,
      discountPct: new Decimal(0),
      maxAllowedPct,
    };
  }

  const rawDiscountPct = gross.gt(0)
    ? totalDiscount.div(gross).mul(100)
    : new Decimal(100);
  const discountPct = rawDiscountPct.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    needsApproval: rawDiscountPct.gt(maxAllowedPct),
    totalDiscount,
    discountPct,
    maxAllowedPct,
  };
}
