import Decimal from "decimal.js";
import type { PaymentMethod } from "@/types/enums";

export interface ShiftSaleForCalc {
  status: string;
  grandTotal: Decimal.Value;
  changeTotal: Decimal.Value;
  payments: Array<{
    paymentMethod: string;
    amount: Decimal.Value;
  }>;
}

export interface ShiftReturnForCalc {
  refundMethod: string;
  refundTotal: Decimal.Value;
}

export interface ShiftMovementForCalc {
  movementType: string;
  amount: Decimal.Value;
}

export interface ShiftCashReconciliationResult {
  totalSalesCount: number;
  voidedSalesCount: number;
  returnsCount: number;
  totalSalesAmount: Decimal;
  cashSalesAmount: Decimal;
  qrisSalesAmount: Decimal;
  transferSalesAmount: Decimal;
  nonCashSalesAmount: Decimal;
  cashRefundsAmount: Decimal;
  nonCashRefundsAmount: Decimal;
  cashInTotal: Decimal;
  cashOutTotal: Decimal;
  expectedCash: Decimal;
}

/**
 * Menghitung ringkasan keuangan & ekspektasi uang tunai di laci kasir secara presisi.
 * Rumus laci tunai:
 * expectedCash = openingCash + cashSalesAmount - cashRefundsAmount + cashInTotal - cashOutTotal
 */
export function calculateShiftReconciliation(params: {
  openingCash: Decimal.Value;
  sales: ShiftSaleForCalc[];
  returns: ShiftReturnForCalc[];
  movements: ShiftMovementForCalc[];
}): ShiftCashReconciliationResult {
  const openingCash = new Decimal(params.openingCash || 0);

  let totalSalesCount = 0;
  let voidedSalesCount = 0;
  let grossCompletedSales = new Decimal(0);
  let cashSalesAmount = new Decimal(0);
  let qrisSalesAmount = new Decimal(0);
  let transferSalesAmount = new Decimal(0);

  for (const sale of params.sales) {
    if (sale.status === "VOIDED") {
      voidedSalesCount++;
      continue;
    }

    totalSalesCount++;
    grossCompletedSales = grossCompletedSales.plus(
      new Decimal(sale.grandTotal || 0),
    );

    let remainingChange = new Decimal(sale.changeTotal || 0);
    for (const payment of sale.payments) {
      const method = payment.paymentMethod as PaymentMethod;
      const amt = new Decimal(payment.amount || 0);
      if (method === "CASH") {
        const netCash = Decimal.max(new Decimal(0), amt.minus(remainingChange));
        remainingChange = Decimal.max(new Decimal(0), remainingChange.minus(amt));
        cashSalesAmount = cashSalesAmount.plus(netCash);
      } else if (method === "QRIS") {
        qrisSalesAmount = qrisSalesAmount.plus(amt);
      } else if (method === "TRANSFER") {
        transferSalesAmount = transferSalesAmount.plus(amt);
      }
    }
  }

  let cashRefundsAmount = new Decimal(0);
  let nonCashRefundsAmount = new Decimal(0);
  for (const ret of params.returns) {
    const amt = new Decimal(ret.refundTotal || 0);
    if (ret.refundMethod === "CASH") {
      cashRefundsAmount = cashRefundsAmount.plus(amt);
    } else {
      nonCashRefundsAmount = nonCashRefundsAmount.plus(amt);
    }
  }

  let cashInTotal = new Decimal(0);
  let cashOutTotal = new Decimal(0);
  for (const mov of params.movements) {
    const amt = new Decimal(mov.amount || 0);
    if (mov.movementType === "CASH_IN") {
      cashInTotal = cashInTotal.plus(amt);
    } else if (mov.movementType === "CASH_OUT") {
      cashOutTotal = cashOutTotal.plus(amt);
    }
  }

  const totalRefunds = cashRefundsAmount.plus(nonCashRefundsAmount);
  const totalSalesAmount = Decimal.max(
    new Decimal(0),
    grossCompletedSales.minus(totalRefunds),
  ).toDecimalPlaces(2);
  const nonCashSalesAmount = qrisSalesAmount
    .plus(transferSalesAmount)
    .toDecimalPlaces(2);

  const expectedCash = openingCash
    .plus(cashSalesAmount)
    .minus(cashRefundsAmount)
    .plus(cashInTotal)
    .minus(cashOutTotal)
    .toDecimalPlaces(2);

  return {
    totalSalesCount,
    voidedSalesCount,
    returnsCount: params.returns.length,
    totalSalesAmount,
    cashSalesAmount: cashSalesAmount.toDecimalPlaces(2),
    qrisSalesAmount: qrisSalesAmount.toDecimalPlaces(2),
    transferSalesAmount: transferSalesAmount.toDecimalPlaces(2),
    nonCashSalesAmount,
    cashRefundsAmount: cashRefundsAmount.toDecimalPlaces(2),
    nonCashRefundsAmount: nonCashRefundsAmount.toDecimalPlaces(2),
    cashInTotal: cashInTotal.toDecimalPlaces(2),
    cashOutTotal: cashOutTotal.toDecimalPlaces(2),
    expectedCash,
  };
}

export function calculateCashDifference(
  closingCashActual: Decimal.Value,
  expectedCash: Decimal.Value,
): Decimal {
  return new Decimal(closingCashActual || 0)
    .minus(new Decimal(expectedCash || 0))
    .toDecimalPlaces(2);
}
