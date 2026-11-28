import Decimal from "decimal.js";
import {
  convertToBaseQty,
  resolveEffectiveUnitPrice,
} from "@/features/inventory/pricing";
import type { ProductCatalogItemDTO, ProductUnitDTO } from "@/types/inventory";

export interface CartLineCalculation {
  qty: Decimal;
  qtyBase: Decimal;
  normalUnitPrice: Decimal;
  effectiveUnitPrice: Decimal;
  appliedTierLabel: string | null;
  grossLineTotal: Decimal;
  discountAmount: Decimal;
  lineTotal: Decimal;
  savingsFromTier: Decimal;
}

/**
 * Menghitung harga satuan efektif (memperhitungkan tier grosir),
 * kuantitas dalam satuan dasar, dan subtotal baris keranjang secara presisi.
 */
export function calculateCartLine(params: {
  product: Pick<ProductCatalogItemDTO, "priceTiers">;
  unit: Pick<ProductUnitDTO, "id" | "sellPrice" | "factorToBase">;
  qty: string | number;
  discountAmount?: string | number;
  storeId?: string;
}): CartLineCalculation {
  const qty = new Decimal(params.qty || "0").toDecimalPlaces(
    3,
    Decimal.ROUND_HALF_UP,
  );
  const normalUnitPrice = new Decimal(params.unit.sellPrice).toDecimalPlaces(2);
  const { unitPrice: effectiveUnitPrice, appliedTierLabel } =
    resolveEffectiveUnitPrice({
      unit: params.unit,
      qty: qty.toString(),
      priceTiers: params.product.priceTiers,
      storeId: params.storeId,
    });

  const qtyBase = convertToBaseQty(qty.toString(), params.unit.factorToBase);
  const grossLineTotal = effectiveUnitPrice
    .mul(qty)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const rawDiscount = new Decimal(params.discountAmount || "0").toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const discountAmount = rawDiscount.gt(grossLineTotal)
    ? grossLineTotal
    : rawDiscount.isNegative()
      ? new Decimal(0)
      : rawDiscount;

  const lineTotal = grossLineTotal
    .minus(discountAmount)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const normalGross = normalUnitPrice
    .mul(qty)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const savingsFromTier = normalGross.gt(grossLineTotal)
    ? normalGross.minus(grossLineTotal).toDecimalPlaces(2)
    : new Decimal(0);

  return {
    qty,
    qtyBase,
    normalUnitPrice,
    effectiveUnitPrice,
    appliedTierLabel,
    grossLineTotal,
    discountAmount,
    lineTotal,
    savingsFromTier,
  };
}

export interface CartTotalsCalculation {
  subtotal: Decimal;
  discountTotal: Decimal;
  taxTotal: Decimal;
  grandTotal: Decimal;
}

export function calculateCartTotals(params: {
  lineTotals: readonly (string | number | Decimal)[];
  discountTotal?: string | number;
  taxTotal?: string | number;
}): CartTotalsCalculation {
  const subtotal = params.lineTotals
    .reduce<Decimal>(
      (acc, val) => acc.plus(new Decimal(val)),
      new Decimal(0),
    )
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const rawDiscount = new Decimal(params.discountTotal || "0").toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const discountTotal = rawDiscount.isNegative()
    ? new Decimal(0)
    : rawDiscount.gt(subtotal)
      ? subtotal
      : rawDiscount;

  const rawTax = new Decimal(params.taxTotal || "0").toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const taxTotal = rawTax.isNegative() ? new Decimal(0) : rawTax;

  const grandTotal = subtotal
    .minus(discountTotal)
    .plus(taxTotal)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    subtotal,
    discountTotal,
    taxTotal,
    grandTotal,
  };
}
