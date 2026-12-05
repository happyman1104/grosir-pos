import Decimal from "decimal.js";

export interface OpnameLineVariance {
  systemQtyBase: Decimal;
  countedQtyBase: Decimal;
  varianceQtyBase: Decimal;
  unitCost: Decimal;
  varianceValue: Decimal;
}

/**
 * Menghitung selisih kuantitas fisik vs sistem (counted - system)
 * serta nilai rupiah selisih berdasarkan HPP satuan dasar.
 */
export function calculateOpnameLineVariance(params: {
  systemQtyBase: Decimal.Value;
  countedQtyBase: Decimal.Value;
  unitCost: Decimal.Value;
}): OpnameLineVariance {
  const systemQtyBase = new Decimal(params.systemQtyBase || "0").toDecimalPlaces(
    3,
    Decimal.ROUND_HALF_UP,
  );
  const countedQtyBase = new Decimal(
    params.countedQtyBase || "0",
  ).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
  const varianceQtyBase = countedQtyBase
    .minus(systemQtyBase)
    .toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
  const unitCost = new Decimal(params.unitCost || "0").toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const varianceValue = varianceQtyBase
    .mul(unitCost)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    systemQtyBase,
    countedQtyBase,
    varianceQtyBase,
    unitCost,
    varianceValue,
  };
}

/**
 * Memvalidasi kuantitas hitung fisik opname terhadap aturan produk timbangan/non-timbangan.
 */
export function validateOpnameCountedQty(params: {
  countedQtyBase: Decimal.Value;
  isWeighable: boolean;
  productName?: string;
}): { valid: boolean; message?: string; qty: Decimal } {
  const qty = new Decimal(params.countedQtyBase || "0").toDecimalPlaces(
    3,
    Decimal.ROUND_HALF_UP,
  );
  if (qty.isNegative()) {
    return {
      valid: false,
      qty,
      message: `Stok fisik${params.productName ? ` untuk "${params.productName}"` : ""} tidak boleh negatif.`,
    };
  }
  if (!params.isWeighable && !qty.isInteger()) {
    return {
      valid: false,
      qty,
      message: `Stok fisik${params.productName ? ` untuk "${params.productName}"` : ""} (produk non-timbangan) harus berupa bilangan bulat.`,
    };
  }
  return { valid: true, qty };
}

export interface OpnameSummary {
  itemCount: number;
  changedItemCount: number;
  totalPositiveVarianceQty: Decimal;
  totalNegativeVarianceQty: Decimal;
  totalVarianceValue: Decimal;
}

export function summarizeOpnameItems(
  items: ReadonlyArray<{
    varianceQtyBase: Decimal.Value;
    varianceValue: Decimal.Value;
  }>,
): OpnameSummary {
  let changedItemCount = 0;
  let totalPositiveVarianceQty = new Decimal(0);
  let totalNegativeVarianceQty = new Decimal(0);
  let totalVarianceValue = new Decimal(0);

  for (const item of items) {
    const qty = new Decimal(item.varianceQtyBase || "0");
    const val = new Decimal(item.varianceValue || "0");

    if (!qty.isZero()) {
      changedItemCount++;
      if (qty.gt(0)) {
        totalPositiveVarianceQty = totalPositiveVarianceQty.plus(qty);
      } else {
        totalNegativeVarianceQty = totalNegativeVarianceQty.plus(qty);
      }
    }
    totalVarianceValue = totalVarianceValue.plus(val);
  }

  return {
    itemCount: items.length,
    changedItemCount,
    totalPositiveVarianceQty: totalPositiveVarianceQty.toDecimalPlaces(
      3,
      Decimal.ROUND_HALF_UP,
    ),
    totalNegativeVarianceQty: totalNegativeVarianceQty.toDecimalPlaces(
      3,
      Decimal.ROUND_HALF_UP,
    ),
    totalVarianceValue: totalVarianceValue.toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    ),
  };
}
