import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import {
  formatJakartaDateTime,
  getJakartaDateString,
  getJakartaDayRange,
  nowUtc,
} from "@/lib/date";
import { PAYMENT_METHODS, type PaymentMethod, type SaleStatus } from "@/types/enums";
import type {
  CashierPerformanceDTO,
  DailySalesPointDTO,
  PaymentMethodBreakdownDTO,
  ReportScope,
  ReportTransactionRowDTO,
  SalesReportDTO,
  TopProductReportDTO,
} from "@/types/report";

function formatDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  return `${d}/${m}/${y}`;
}

function enumerateDateKeys(startDate: string, endDate: string): string[] {
  const start = new Date(`${startDate}T00:00:00.000+07:00`);
  const end = new Date(`${endDate}T00:00:00.000+07:00`);
  const diffDays = Math.floor(
    (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diffDays > 62) {
    return [];
  }

  const keys: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    keys.push(getJakartaDateString(cursor));
    cursor.setTime(cursor.getTime() + 24 * 60 * 60 * 1000);
  }
  return keys;
}

export const reportRepository = {
  async getSalesReport(params: {
    tenantId: string;
    tenantName: string;
    storeId: string;
    storeCode: string;
    storeName: string;
    scope: ReportScope;
    startDate: string;
    endDate: string;
  }): Promise<SalesReportDTO> {
    const startBoundary = getJakartaDayRange(params.startDate).start;
    const endBoundary = getJakartaDayRange(params.endDate).end;

    const sales = await prisma.sale.findMany({
      where: {
        tenantId: params.tenantId,
        ...(params.scope === "CURRENT_STORE" ? { storeId: params.storeId } : {}),
        soldAt: {
          gte: startBoundary,
          lte: endBoundary,
        },
      },
      include: {
        store: { select: { id: true, code: true, name: true } },
        cashierUser: { select: { id: true, fullName: true } },
        customer: { select: { name: true } },
        items: {
          include: {
            product: { select: { baseUnit: true } },
          },
        },
        payments: true,
        returns: {
          include: {
            items: true,
          },
        },
      },
      orderBy: [{ soldAt: "desc" }, { createdAt: "desc" }],
    });

    let completedTransactions = 0;
    let voidedTransactions = 0;
    let totalLineItems = 0;
    let grossSales = new Decimal(0);
    let totalDiscounts = new Decimal(0);
    let netRevenue = new Decimal(0);
    let estimatedCogs = new Decimal(0);
    let shortageSalesCount = 0;

    // Payment breakdown accumulators
    const paymentAcc = new Map<
      PaymentMethod,
      { amount: Decimal; saleIds: Set<string> }
    >();
    for (const method of PAYMENT_METHODS) {
      paymentAcc.set(method, { amount: new Decimal(0), saleIds: new Set() });
    }

    // Daily accumulators
    const dailyAcc = new Map<
      string,
      { transactions: number; revenue: Decimal; cogs: Decimal }
    >();
    for (const key of enumerateDateKeys(params.startDate, params.endDate)) {
      dailyAcc.set(key, {
        transactions: 0,
        revenue: new Decimal(0),
        cogs: new Decimal(0),
      });
    }

    // Product accumulators
    const productAcc = new Map<
      string,
      {
        productId: string;
        sku: string;
        name: string;
        baseUnit: string;
        qtyBaseSold: Decimal;
        revenue: Decimal;
        cogs: Decimal;
        saleIds: Set<string>;
      }
    >();

    // Cashier accumulators
    const cashierAcc = new Map<
      string,
      {
        cashierUserId: string;
        cashierName: string;
        completedTransactions: number;
        voidedTransactions: number;
        netRevenue: Decimal;
        estimatedProfit: Decimal;
      }
    >();

    const transactions: ReportTransactionRowDTO[] = [];

    for (const sale of sales) {
      let saleCogs = new Decimal(0);
      let saleItemDiscounts = new Decimal(0);

      for (const item of sale.items) {
        const lineCogs = new Decimal(item.costPriceSnapshot.toString())
          .mul(new Decimal(item.qty.toString()))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        saleCogs = saleCogs.plus(lineCogs);
        saleItemDiscounts = saleItemDiscounts.plus(
          new Decimal(item.discountAmount.toString()),
        );
      }

      // Hitung pengurangan akibat retur sebagian (PARTIAL_RETURN)
      let saleReturnedTotal = new Decimal(0);
      let saleReturnedCogs = new Decimal(0);
      const returnedByProduct = new Map<
        string,
        { qtyBase: Decimal; revenue: Decimal; cogs: Decimal }
      >();

      for (const ret of sale.returns) {
        saleReturnedTotal = saleReturnedTotal.plus(
          new Decimal(ret.refundTotal.toString()),
        );
        for (const ri of ret.items) {
          const riCogs = new Decimal(ri.costPriceSnapshot.toString())
            .mul(new Decimal(ri.qty.toString()))
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          saleReturnedCogs = saleReturnedCogs.plus(riCogs);

          const prev = returnedByProduct.get(ri.productId) ?? {
            qtyBase: new Decimal(0),
            revenue: new Decimal(0),
            cogs: new Decimal(0),
          };
          prev.qtyBase = prev.qtyBase.plus(new Decimal(ri.qtyBase.toString()));
          prev.revenue = prev.revenue.plus(
            new Decimal(ri.refundAmount.toString()),
          );
          prev.cogs = prev.cogs.plus(riCogs);
          returnedByProduct.set(ri.productId, prev);
        }
      }

      const rawSaleGrandTotal = new Decimal(sale.grandTotal.toString());
      const saleGrandTotal = Decimal.max(
        new Decimal(0),
        rawSaleGrandTotal.minus(saleReturnedTotal),
      ).toDecimalPlaces(2);
      const effectiveSaleCogs = Decimal.max(
        new Decimal(0),
        saleCogs.minus(saleReturnedCogs),
      ).toDecimalPlaces(2);
      const saleOrderDiscount = new Decimal(sale.discountTotal.toString());
      const saleProfit = saleGrandTotal
        .minus(effectiveSaleCogs)
        .toDecimalPlaces(2);

      const cashierEntry = cashierAcc.get(sale.cashierUser.id) ?? {
        cashierUserId: sale.cashierUser.id,
        cashierName: sale.cashierUser.fullName,
        completedTransactions: 0,
        voidedTransactions: 0,
        netRevenue: new Decimal(0),
        estimatedProfit: new Decimal(0),
      };

      const paymentMethods = Array.from(
        new Set(sale.payments.map((p) => p.paymentMethod as PaymentMethod)),
      );

      transactions.push({
        id: sale.id,
        receiptNumber: sale.receiptNumber,
        soldAt: sale.soldAt.toISOString(),
        soldAtJakarta: formatJakartaDateTime(sale.soldAt),
        storeId: sale.store.id,
        storeCode: sale.store.code,
        storeName: sale.store.name,
        cashierName: sale.cashierUser.fullName,
        customerName: sale.customer?.name ?? null,
        status: sale.status as SaleStatus,
        paymentMethods,
        itemCount: sale.items.length,
        subtotal: new Decimal(sale.subtotal.toString())
          .plus(saleItemDiscounts)
          .toFixed(2),
        discountTotal: saleOrderDiscount.plus(saleItemDiscounts).toFixed(2),
        grandTotal: saleGrandTotal.toFixed(2),
        cogs: effectiveSaleCogs.toFixed(2),
        profit: saleProfit.toFixed(2),
        hasStockShortage: sale.hasStockShortage,
      });

      if (sale.status === "VOIDED") {
        voidedTransactions++;
        cashierEntry.voidedTransactions++;
        cashierAcc.set(sale.cashierUser.id, cashierEntry);
        continue;
      }

      completedTransactions++;
      totalLineItems += sale.items.length;
      if (sale.hasStockShortage) {
        shortageSalesCount++;
      }

      grossSales = grossSales
        .plus(new Decimal(sale.subtotal.toString()))
        .plus(saleItemDiscounts)
        .minus(saleReturnedTotal);
      totalDiscounts = totalDiscounts
        .plus(saleOrderDiscount)
        .plus(saleItemDiscounts);
      netRevenue = netRevenue.plus(saleGrandTotal);
      estimatedCogs = estimatedCogs.plus(effectiveSaleCogs);

      cashierEntry.completedTransactions++;
      cashierEntry.netRevenue = cashierEntry.netRevenue.plus(saleGrandTotal);
      cashierEntry.estimatedProfit =
        cashierEntry.estimatedProfit.plus(saleProfit);
      cashierAcc.set(sale.cashierUser.id, cashierEntry);

      // Daily series aggregation (zona WIB)
      const dateKey = getJakartaDateString(sale.soldAt);
      const dayEntry = dailyAcc.get(dateKey) ?? {
        transactions: 0,
        revenue: new Decimal(0),
        cogs: new Decimal(0),
      };
      dayEntry.transactions++;
      dayEntry.revenue = dayEntry.revenue.plus(saleGrandTotal);
      dayEntry.cogs = dayEntry.cogs.plus(effectiveSaleCogs);
      dailyAcc.set(dateKey, dayEntry);

      // Payment breakdown (kurangi kembalian dari porsi CASH + kurangi refund retur)
      let remainingChange = new Decimal(sale.changeTotal.toString());
      for (const payment of sale.payments) {
        const method = payment.paymentMethod as PaymentMethod;
        const bucket = paymentAcc.get(method);
        if (!bucket) continue;

        let effectiveAmount = new Decimal(payment.amount.toString());
        if (method === "CASH" && remainingChange.gt(0)) {
          const deduction = Decimal.min(effectiveAmount, remainingChange);
          effectiveAmount = effectiveAmount.minus(deduction);
          remainingChange = remainingChange.minus(deduction);
        }

        bucket.amount = bucket.amount.plus(effectiveAmount);
        bucket.saleIds.add(sale.id);
      }

      for (const ret of sale.returns) {
        const method = ret.refundMethod as PaymentMethod;
        const bucket = paymentAcc.get(method);
        if (bucket) {
          bucket.amount = bucket.amount.minus(
            new Decimal(ret.refundTotal.toString()),
          );
        }
      }

      // Product aggregation (net setelah retur sebagian)
      for (const item of sale.items) {
        const lineRevenue = new Decimal(item.lineTotal.toString());
        const lineCogs = new Decimal(item.costPriceSnapshot.toString())
          .mul(new Decimal(item.qty.toString()))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

        const prodEntry = productAcc.get(item.productId) ?? {
          productId: item.productId,
          sku: item.skuSnapshot,
          name: item.productNameSnapshot,
          baseUnit: item.product.baseUnit,
          qtyBaseSold: new Decimal(0),
          revenue: new Decimal(0),
          cogs: new Decimal(0),
          saleIds: new Set<string>(),
        };

        prodEntry.qtyBaseSold = prodEntry.qtyBaseSold.plus(
          new Decimal(item.qtyBase.toString()),
        );
        prodEntry.revenue = prodEntry.revenue.plus(lineRevenue);
        prodEntry.cogs = prodEntry.cogs.plus(lineCogs);
        prodEntry.saleIds.add(sale.id);
        productAcc.set(item.productId, prodEntry);
      }

      for (const [productId, prodRet] of returnedByProduct.entries()) {
        const prodEntry = productAcc.get(productId);
        if (!prodEntry) continue;
        prodEntry.qtyBaseSold = Decimal.max(
          new Decimal(0),
          prodEntry.qtyBaseSold.minus(prodRet.qtyBase),
        );
        prodEntry.revenue = Decimal.max(
          new Decimal(0),
          prodEntry.revenue.minus(prodRet.revenue),
        );
        prodEntry.cogs = Decimal.max(
          new Decimal(0),
          prodEntry.cogs.minus(prodRet.cogs),
        );
        productAcc.set(productId, prodEntry);
      }
    }

    const grossProfit = netRevenue.minus(estimatedCogs).toDecimalPlaces(2);
    const grossMarginPct = netRevenue.gt(0)
      ? grossProfit.div(netRevenue).mul(100).toDecimalPlaces(2)
      : new Decimal(0);
    const averageOrderValue =
      completedTransactions > 0
        ? netRevenue.div(completedTransactions).toDecimalPlaces(2)
        : new Decimal(0);

    // Serialize payment breakdown
    let totalPaymentsSum = new Decimal(0);
    for (const bucket of paymentAcc.values()) {
      totalPaymentsSum = totalPaymentsSum.plus(bucket.amount);
    }

    const paymentBreakdown: PaymentMethodBreakdownDTO[] = PAYMENT_METHODS.map(
      (method) => {
        const bucket = paymentAcc.get(method)!;
        const pct = totalPaymentsSum.gt(0)
          ? bucket.amount.div(totalPaymentsSum).mul(100).toDecimalPlaces(1)
          : new Decimal(0);
        return {
          method,
          transactionCount: bucket.saleIds.size,
          totalAmount: bucket.amount.toFixed(2),
          percentage: pct.toFixed(1),
        };
      },
    );

    // Serialize daily series sorted chronologically
    const dailySeries: DailySalesPointDTO[] = Array.from(dailyAcc.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, val]) => {
        const profit = val.revenue.minus(val.cogs).toDecimalPlaces(2);
        const marginPct = val.revenue.gt(0)
          ? profit.div(val.revenue).mul(100).toDecimalPlaces(2)
          : new Decimal(0);
        return {
          date,
          dateLabel: formatDateLabel(date),
          transactions: val.transactions,
          revenue: val.revenue.toFixed(2),
          cogs: val.cogs.toFixed(2),
          profit: profit.toFixed(2),
          marginPct: marginPct.toFixed(2),
        };
      });

    // Serialize top products sorted by revenue desc
    const topProducts: TopProductReportDTO[] = Array.from(productAcc.values())
      .sort((a, b) => b.revenue.comparedTo(a.revenue))
      .slice(0, 100)
      .map((p) => {
        const profit = p.revenue.minus(p.cogs).toDecimalPlaces(2);
        const marginPct = p.revenue.gt(0)
          ? profit.div(p.revenue).mul(100).toDecimalPlaces(2)
          : new Decimal(0);
        return {
          productId: p.productId,
          sku: p.sku,
          name: p.name,
          baseUnit: p.baseUnit,
          qtyBaseSold: p.qtyBaseSold.toFixed(3),
          transactionsCount: p.saleIds.size,
          revenue: p.revenue.toFixed(2),
          cogs: p.cogs.toFixed(2),
          profit: profit.toFixed(2),
          marginPct: marginPct.toFixed(2),
        };
      });

    // Serialize cashier performance sorted by netRevenue desc
    const cashierPerformance: CashierPerformanceDTO[] = Array.from(
      cashierAcc.values(),
    )
      .sort((a, b) => b.netRevenue.comparedTo(a.netRevenue))
      .map((c) => ({
        cashierUserId: c.cashierUserId,
        cashierName: c.cashierName,
        completedTransactions: c.completedTransactions,
        voidedTransactions: c.voidedTransactions,
        netRevenue: c.netRevenue.toFixed(2),
        estimatedProfit: c.estimatedProfit.toFixed(2),
      }));

    return {
      meta: {
        tenantName: params.tenantName,
        scope: params.scope,
        storeCode: params.scope === "CURRENT_STORE" ? params.storeCode : null,
        storeName:
          params.scope === "CURRENT_STORE"
            ? `[${params.storeCode}] ${params.storeName}`
            : "Semua Cabang (Gabungan)",
        startDate: params.startDate,
        endDate: params.endDate,
        generatedAtJakarta: formatJakartaDateTime(nowUtc()),
      },
      summary: {
        totalTransactions: sales.length,
        completedTransactions,
        voidedTransactions,
        totalLineItems,
        grossSales: grossSales.toFixed(2),
        totalDiscounts: totalDiscounts.toFixed(2),
        netRevenue: netRevenue.toFixed(2),
        estimatedCogs: estimatedCogs.toFixed(2),
        grossProfit: grossProfit.toFixed(2),
        grossMarginPct: grossMarginPct.toFixed(2),
        averageOrderValue: averageOrderValue.toFixed(2),
        shortageSalesCount,
      },
      paymentBreakdown,
      dailySeries,
      topProducts,
      cashierPerformance,
      transactions,
    };
  },
};
