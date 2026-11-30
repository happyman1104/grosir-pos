import Decimal from "decimal.js";

/**
 * Menghitung HPP baru menggunakan metode Moving Average (rata-rata tertimbang):
 * - Jika total stok sebelum pembelian <= 0 (kosong atau minus), HPP langsung memakai harga beli baru.
 * - Jika total stok > 0:
 *   newCost = ((currentQty * currentCost) + (incomingQty * incomingUnitCost)) / (currentQty + incomingQty)
 */
export function calculateMovingAverageCost(params: {
  currentTotalQtyBase: Decimal.Value;
  currentCostPrice: Decimal.Value;
  incomingQtyBase: Decimal.Value;
  incomingUnitCostBase: Decimal.Value;
}): Decimal {
  const currentQty = new Decimal(params.currentTotalQtyBase || 0);
  const currentCost = new Decimal(params.currentCostPrice || 0);
  const incomingQty = new Decimal(params.incomingQtyBase || 0);
  const incomingCost = new Decimal(params.incomingUnitCostBase || 0);

  if (incomingQty.lte(0)) {
    return currentCost.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  if (currentQty.lte(0)) {
    return incomingCost.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  const existingValue = currentQty.mul(currentCost);
  const incomingValue = incomingQty.mul(incomingCost);
  const totalQty = currentQty.plus(incomingQty);

  return existingValue
    .plus(incomingValue)
    .div(totalQty)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}
