import Decimal from "decimal.js";

export interface ReturnableSaleItemInput {
  saleItemId: string;
  productId: string;
  productNameSnapshot: string;
  skuSnapshot: string;
  unitNameSnapshot: string;
  factorToBaseSnapshot: Decimal.Value;
  qty: Decimal.Value;
  unitPriceSnapshot: Decimal.Value;
  costPriceSnapshot: Decimal.Value;
  lineTotal: Decimal.Value;
  alreadyReturnedQty: Decimal.Value;
}

export interface RequestedReturnLineInput {
  saleItemId: string;
  qty: Decimal.Value;
}

export interface CalculatedReturnLine {
  saleItemId: string;
  productId: string;
  productNameSnapshot: string;
  skuSnapshot: string;
  unitNameSnapshot: string;
  factorToBaseSnapshot: Decimal;
  qty: Decimal;
  qtyBase: Decimal;
  unitPriceSnapshot: Decimal;
  costPriceSnapshot: Decimal;
  refundAmount: Decimal;
}

export interface PartialReturnCalculationResult {
  items: CalculatedReturnLine[];
  refundTotal: Decimal;
  isFullRemainingReturn: boolean;
}

/**
 * Menghitung nominal pengembalian dana per baris retur sebagian secara akurat
 * termasuk penyesuaian proporsional apabila struk memiliki diskon transaksi / pajak,
 * serta mencegah akumulasi refund melebihi grandTotal struk.
 */
export function calculatePartialReturn(params: {
  saleSubtotal: Decimal.Value;
  saleGrandTotal: Decimal.Value;
  saleDeliveryFee?: Decimal.Value;
  previousRefundTotal: Decimal.Value;
  saleItems: ReturnableSaleItemInput[];
  requestedItems: RequestedReturnLineInput[];
}): PartialReturnCalculationResult {
  if (params.requestedItems.length === 0) {
    throw new Error("Minimal pilih 1 item untuk diretur.");
  }

  const saleSubtotal = new Decimal(params.saleSubtotal || 0);
  const saleGrandTotal = new Decimal(params.saleGrandTotal || 0);
  const saleDeliveryFee = new Decimal(params.saleDeliveryFee || 0);
  const merchandiseGrandTotal = Decimal.max(
    new Decimal(0),
    saleGrandTotal.minus(saleDeliveryFee),
  ).toDecimalPlaces(2);
  const previousRefundTotal = new Decimal(params.previousRefundTotal || 0);

  const itemMap = new Map(params.saleItems.map((item) => [item.saleItemId, item]));
  const seenIds = new Set<string>();

  // Faktor skala proporsional khusus komponen barang (mengecualikan ongkir agar ongkir tidak ikut direfund)
  const orderScaleFactor = saleSubtotal.gt(0)
    ? merchandiseGrandTotal.div(saleSubtotal)
    : new Decimal(1);

  const calculatedLines: CalculatedReturnLine[] = [];
  const requestedQtyMap = new Map<string, Decimal>();

  for (const req of params.requestedItems) {
    if (seenIds.has(req.saleItemId)) {
      throw new Error("Item retur duplikat pada permintaan yang sama.");
    }
    seenIds.add(req.saleItemId);

    const saleItem = itemMap.get(req.saleItemId);
    if (!saleItem) {
      throw new Error("Salah satu item retur tidak ditemukan pada struk ini.");
    }

    const reqQty = new Decimal(req.qty || 0).toDecimalPlaces(3);
    if (reqQty.lte(0)) {
      throw new Error(
        `Kuantitas retur "${saleItem.productNameSnapshot}" harus lebih besar dari 0.`,
      );
    }

    const originalQty = new Decimal(saleItem.qty || 0);
    const alreadyReturned = new Decimal(saleItem.alreadyReturnedQty || 0);
    const remainingQty = originalQty.minus(alreadyReturned).toDecimalPlaces(3);

    if (reqQty.gt(remainingQty)) {
      throw new Error(
        `Kuantitas retur "${saleItem.productNameSnapshot}" (${reqQty.toString()}) melebihi sisa yang dapat diretur (${remainingQty.toString()} ${saleItem.unitNameSnapshot}).`,
      );
    }

    requestedQtyMap.set(req.saleItemId, reqQty);

    const factorToBase = new Decimal(saleItem.factorToBaseSnapshot || 1);
    const qtyBase = reqQty.mul(factorToBase).toDecimalPlaces(3);
    const lineTotal = new Decimal(saleItem.lineTotal || 0);

    // Nilai efektif per 1 satuan (memperhitungkan diskon item & diskon order proporsional)
    const unitEffectiveNet = originalQty.gt(0)
      ? lineTotal.div(originalQty).mul(orderScaleFactor)
      : new Decimal(0);

    const refundAmount = reqQty
      .mul(unitEffectiveNet)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    calculatedLines.push({
      saleItemId: saleItem.saleItemId,
      productId: saleItem.productId,
      productNameSnapshot: saleItem.productNameSnapshot,
      skuSnapshot: saleItem.skuSnapshot,
      unitNameSnapshot: saleItem.unitNameSnapshot,
      factorToBaseSnapshot: factorToBase,
      qty: reqQty,
      qtyBase,
      unitPriceSnapshot: new Decimal(saleItem.unitPriceSnapshot || 0),
      costPriceSnapshot: new Decimal(saleItem.costPriceSnapshot || 0),
      refundAmount,
    });
  }

  // Cek apakah seluruh sisa item di struk ini habis diretur pada operasi ini
  let isFullRemainingReturn = true;
  for (const item of params.saleItems) {
    const originalQty = new Decimal(item.qty || 0);
    const alreadyReturned = new Decimal(item.alreadyReturnedQty || 0);
    const returningNow = requestedQtyMap.get(item.saleItemId) ?? new Decimal(0);
    if (alreadyReturned.plus(returningNow).lt(originalQty)) {
      isFullRemainingReturn = false;
      break;
    }
  }

  let refundTotal = calculatedLines.reduce<Decimal>(
    (acc, line) => acc.plus(line.refundAmount),
    new Decimal(0),
  );

  const maxRemainingRefundable = Decimal.max(
    new Decimal(0),
    merchandiseGrandTotal.minus(previousRefundTotal),
  ).toDecimalPlaces(2);

  // Koreksi pembulatan saat retur menghabiskan semua sisa atau melebihi batas grandTotal.
  // Distribusikan delta hanya pada baris bernilai refund > 0 (dari belakang ke depan)
  // agar baris gratis (diskon 100%) tidak menerima dana bayangan atau merusak sum(items) === refundTotal.
  if (isFullRemainingReturn || refundTotal.gt(maxRemainingRefundable)) {
    let remainingDelta = maxRemainingRefundable
      .minus(refundTotal)
      .toDecimalPlaces(2);

    if (!remainingDelta.isZero() && calculatedLines.length > 0) {
      for (
        let i = calculatedLines.length - 1;
        i >= 0 && !remainingDelta.isZero();
        i--
      ) {
        const line = calculatedLines[i];
        if (!line.refundAmount.gt(0)) continue;

        if (remainingDelta.gt(0)) {
          line.refundAmount = line.refundAmount
            .plus(remainingDelta)
            .toDecimalPlaces(2);
          remainingDelta = new Decimal(0);
        } else {
          const deduction = Decimal.min(line.refundAmount, remainingDelta.abs());
          line.refundAmount = line.refundAmount
            .minus(deduction)
            .toDecimalPlaces(2);
          remainingDelta = remainingDelta.plus(deduction).toDecimalPlaces(2);
        }
      }
    }

    refundTotal = calculatedLines
      .reduce<Decimal>((acc, line) => acc.plus(line.refundAmount), new Decimal(0))
      .toDecimalPlaces(2);
  }

  return {
    items: calculatedLines,
    refundTotal: refundTotal.toDecimalPlaces(2),
    isFullRemainingReturn,
  };
}
