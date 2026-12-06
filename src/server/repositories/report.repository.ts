import Decimal from "decimal.js";
import { computeInventoryValuationReport } from "@/features/reports/inventory-analytics";
import { prisma } from "@/infrastructure/database/prisma";
import {
  formatJakartaDateTime,
  getJakartaDateString,
  getJakartaDayRange,
  nowUtc,
} from "@/lib/date";
import {
  PAYMENT_METHODS,
  SALE_CHANNELS,
  type PaymentMethod,
  type SaleChannel,
  type SaleStatus,
} from "@/types/enums";
import type {
  CashierPerformanceDTO,
  ChannelBreakdownDTO,
  DailySalesPointDTO,
  DeadStockDaysOption,
  InventoryReportDTO,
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
    maxTransactions?: number;
  }): Promise<SalesReportDTO> {
    const startBoundary = getJakartaDayRange(params.startDate).start;
    const endBoundary = getJakartaDayRange(params.endDate).end;
    const storeScopeFilter =
      params.scope === "CURRENT_STORE" ? { storeId: params.storeId } : {};

    const [sales, periodReturns] = await Promise.all([
      prisma.sale.findMany({
        where: {
          tenantId: params.tenantId,
          ...storeScopeFilter,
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
      }),
      prisma.saleReturn.findMany({
        where: {
          tenantId: params.tenantId,
          ...storeScopeFilter,
          returnedAt: {
            gte: startBoundary,
            lte: endBoundary,
          },
          sale: {
            status: { not: "VOIDED" },
          },
        },
        include: {
          items: true,
          sale: {
            select: {
              id: true,
              channel: true,
              grandTotal: true,
              taxTotal: true,
              deliveryFee: true,
              cashierUser: { select: { id: true, fullName: true } },
            },
          },
        },
      }),
    ]);

    let completedTransactions = 0;
    let voidedTransactions = 0;
    let totalLineItems = 0;
    let grossSales = new Decimal(0);
    let totalDiscounts = new Decimal(0);
    let taxTotal = new Decimal(0);
    let returnsTotal = new Decimal(0);
    let deliveryFeeTotal = new Decimal(0);
    let netRevenue = new Decimal(0);
    let estimatedCogs = new Decimal(0);
    let shortageSalesCount = 0;

    // Channel breakdown accumulators (POS vs ONLINE)
    const channelAcc = new Map<
      SaleChannel,
      { transactions: number; revenue: Decimal; cogs: Decimal }
    >();
    for (const ch of SALE_CHANNELS) {
      channelAcc.set(ch, {
        transactions: 0,
        revenue: new Decimal(0),
        cogs: new Decimal(0),
      });
    }

    // Payment breakdown accumulators
    const paymentAcc = new Map<
      PaymentMethod,
      { amount: Decimal; refundAmount: Decimal; saleIds: Set<string> }
    >();
    for (const method of PAYMENT_METHODS) {
      paymentAcc.set(method, {
        amount: new Decimal(0),
        refundAmount: new Decimal(0),
        saleIds: new Set(),
      });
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
    const periodSaleMerchandiseMap = new Map<
      string,
      { merchandiseNet: Decimal; dateKey: string; channel: SaleChannel }
    >();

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

      // Hitung total retur atas struk ini untuk tampilan baris Detail Transaksi
      let saleAllReturnedTotal = new Decimal(0);
      let saleAllReturnedCogs = new Decimal(0);
      for (const ret of sale.returns) {
        saleAllReturnedTotal = saleAllReturnedTotal.plus(
          new Decimal(ret.refundTotal.toString()),
        );
        for (const ri of ret.items) {
          const riCogs = new Decimal(ri.costPriceSnapshot.toString())
            .mul(new Decimal(ri.qty.toString()))
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          saleAllReturnedCogs = saleAllReturnedCogs.plus(riCogs);
        }
      }

      const saleTaxTotal = new Decimal(sale.taxTotal.toString());
      const saleDeliveryFee = new Decimal(sale.deliveryFee.toString());
      const saleChannel: SaleChannel =
        sale.channel === "ONLINE" ? "ONLINE" : "POS";
      const rawMerchandiseTotal = Decimal.max(
        new Decimal(0),
        new Decimal(sale.grandTotal.toString())
          .minus(saleDeliveryFee)
          .minus(saleTaxTotal),
      ).toDecimalPlaces(2);
      const txMerchandiseNet = Decimal.max(
        new Decimal(0),
        rawMerchandiseTotal.minus(saleAllReturnedTotal),
      ).toDecimalPlaces(2);
      const txEffectiveCogs = Decimal.max(
        new Decimal(0),
        saleCogs.minus(saleAllReturnedCogs),
      ).toDecimalPlaces(2);
      const saleOrderDiscount = new Decimal(sale.discountTotal.toString());
      const saleSubtotalDec = new Decimal(sale.subtotal.toString());
      const txProfit = txMerchandiseNet
        .minus(txEffectiveCogs)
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

      if (
        params.maxTransactions === undefined ||
        transactions.length < params.maxTransactions
      ) {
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
          channel: saleChannel,
          status: sale.status as SaleStatus,
          paymentMethods,
          itemCount: sale.items.length,
          subtotal: saleSubtotalDec.plus(saleItemDiscounts).toFixed(2),
          discountTotal: saleOrderDiscount.plus(saleItemDiscounts).toFixed(2),
          grandTotal: txMerchandiseNet.toFixed(2),
          cogs: txEffectiveCogs.toFixed(2),
          profit: txProfit.toFixed(2),
          hasStockShortage: sale.hasStockShortage,
        });
      }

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

      grossSales = grossSales.plus(saleSubtotalDec).plus(saleItemDiscounts);
      totalDiscounts = totalDiscounts
        .plus(saleOrderDiscount)
        .plus(saleItemDiscounts);
      taxTotal = taxTotal.plus(saleTaxTotal);
      deliveryFeeTotal = deliveryFeeTotal.plus(saleDeliveryFee);
      netRevenue = netRevenue.plus(rawMerchandiseTotal);
      estimatedCogs = estimatedCogs.plus(saleCogs);

      const channelBucket = channelAcc.get(saleChannel)!;
      channelBucket.transactions++;
      channelBucket.revenue = channelBucket.revenue.plus(rawMerchandiseTotal);
      channelBucket.cogs = channelBucket.cogs.plus(saleCogs);

      const saleProfitGrossOfPeriodReturns = rawMerchandiseTotal
        .minus(saleCogs)
        .toDecimalPlaces(2);
      cashierEntry.completedTransactions++;
      cashierEntry.netRevenue =
        cashierEntry.netRevenue.plus(rawMerchandiseTotal);
      cashierEntry.estimatedProfit = cashierEntry.estimatedProfit.plus(
        saleProfitGrossOfPeriodReturns,
      );
      cashierAcc.set(sale.cashierUser.id, cashierEntry);

      // Daily series aggregation (zona WIB)
      const dateKey = getJakartaDateString(sale.soldAt);
      const dayEntry = dailyAcc.get(dateKey) ?? {
        transactions: 0,
        revenue: new Decimal(0),
        cogs: new Decimal(0),
      };
      dayEntry.transactions++;
      dayEntry.revenue = dayEntry.revenue.plus(rawMerchandiseTotal);
      dayEntry.cogs = dayEntry.cogs.plus(saleCogs);
      dailyAcc.set(dateKey, dayEntry);

      periodSaleMerchandiseMap.set(sale.id, {
        merchandiseNet: rawMerchandiseTotal,
        dateKey,
        channel: saleChannel,
      });

      // Payment breakdown (kurangi kembalian dari porsi CASH)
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

      // Alokasikan diskon level-order & pajak barang secara proporsional ke tiap produk
      const orderScaleFactor = saleSubtotalDec.gt(0)
        ? rawMerchandiseTotal.div(saleSubtotalDec)
        : new Decimal(1);

      const allocatedItemRevenues = sale.items.map((item) =>
        new Decimal(item.lineTotal.toString())
          .mul(orderScaleFactor)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
      );
      const allocatedSum = allocatedItemRevenues.reduce(
        (acc, val) => acc.plus(val),
        new Decimal(0),
      );
      const roundingDiff = rawMerchandiseTotal.minus(allocatedSum);
      if (!roundingDiff.isZero() && allocatedItemRevenues.length > 0) {
        let targetIdx = -1;
        for (let idx = allocatedItemRevenues.length - 1; idx >= 0; idx--) {
          if (new Decimal(sale.items[idx].lineTotal.toString()).gt(0)) {
            targetIdx = idx;
            break;
          }
        }
        if (targetIdx >= 0) {
          allocatedItemRevenues[targetIdx] = Decimal.max(
            new Decimal(0),
            allocatedItemRevenues[targetIdx].plus(roundingDiff),
          ).toDecimalPlaces(2);
        }
      }

      sale.items.forEach((item, idx) => {
        const lineRevenue = allocatedItemRevenues[idx] ?? new Decimal(0);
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
      });
    }

    // Atribusikan seluruh retur berdasarkan tanggal returnedAt dalam periode laporan
    const periodRefundBySale = new Map<string, Decimal>();
    for (const ret of periodReturns) {
      const retAmount = new Decimal(ret.refundTotal.toString());
      returnsTotal = returnsTotal.plus(retAmount);

      const prevForSale = periodRefundBySale.get(ret.saleId) ?? new Decimal(0);
      periodRefundBySale.set(ret.saleId, prevForSale.plus(retAmount));

      let retCogs = new Decimal(0);
      for (const ri of ret.items) {
        const riCogs = new Decimal(ri.costPriceSnapshot.toString())
          .mul(new Decimal(ri.qty.toString()))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        retCogs = retCogs.plus(riCogs);

        const prodEntry = productAcc.get(ri.productId);
        if (prodEntry) {
          prodEntry.qtyBaseSold = Decimal.max(
            new Decimal(0),
            prodEntry.qtyBaseSold.minus(new Decimal(ri.qtyBase.toString())),
          );
          prodEntry.revenue = Decimal.max(
            new Decimal(0),
            prodEntry.revenue.minus(new Decimal(ri.refundAmount.toString())),
          );
          prodEntry.cogs = Decimal.max(
            new Decimal(0),
            prodEntry.cogs.minus(riCogs),
          );
          productAcc.set(ri.productId, prodEntry);
        }
      }

      netRevenue = netRevenue.minus(retAmount);
      estimatedCogs = estimatedCogs.minus(retCogs).toDecimalPlaces(2);

      const retChannel: SaleChannel =
        ret.sale.channel === "ONLINE" ? "ONLINE" : "POS";
      const retChannelBucket = channelAcc.get(retChannel);
      if (retChannelBucket) {
        retChannelBucket.revenue = retChannelBucket.revenue.minus(retAmount);
        retChannelBucket.cogs = retChannelBucket.cogs
          .minus(retCogs)
          .toDecimalPlaces(2);
      }

      const retDateKey = getJakartaDateString(ret.returnedAt);
      const dayEntry = dailyAcc.get(retDateKey) ?? {
        transactions: 0,
        revenue: new Decimal(0),
        cogs: new Decimal(0),
      };
      dayEntry.revenue = dayEntry.revenue.minus(retAmount);
      dayEntry.cogs = dayEntry.cogs.minus(retCogs).toDecimalPlaces(2);
      dailyAcc.set(retDateKey, dayEntry);

      const cashierId = ret.sale.cashierUser.id;
      const cashierEntry = cashierAcc.get(cashierId) ?? {
        cashierUserId: cashierId,
        cashierName: ret.sale.cashierUser.fullName,
        completedTransactions: 0,
        voidedTransactions: 0,
        netRevenue: new Decimal(0),
        estimatedProfit: new Decimal(0),
      };
      cashierEntry.netRevenue = cashierEntry.netRevenue.minus(retAmount);
      cashierEntry.estimatedProfit = cashierEntry.estimatedProfit.minus(
        retAmount.minus(retCogs),
      );
      cashierAcc.set(cashierId, cashierEntry);

      const refundMethod = ret.refundMethod as PaymentMethod;
      const paymentBucket = paymentAcc.get(refundMethod);
      if (paymentBucket) {
        paymentBucket.refundAmount = paymentBucket.refundAmount.plus(retAmount);
        paymentBucket.amount = paymentBucket.amount.minus(retAmount);
      }
    }

    // Kurangi jumlah transaksi selesai jika struk periode ini diretur 100% nilainya
    for (const [saleId, totalReturnedInPeriod] of periodRefundBySale.entries()) {
      const meta = periodSaleMerchandiseMap.get(saleId);
      if (meta && totalReturnedInPeriod.gte(meta.merchandiseNet)) {
        completedTransactions = Math.max(0, completedTransactions - 1);
        const dayEntry = dailyAcc.get(meta.dateKey);
        if (dayEntry) {
          dayEntry.transactions = Math.max(0, dayEntry.transactions - 1);
        }
        const chBucket = channelAcc.get(meta.channel);
        if (chBucket) {
          chBucket.transactions = Math.max(0, chBucket.transactions - 1);
        }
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

    let positiveChannelRevSum = new Decimal(0);
    for (const bucket of channelAcc.values()) {
      if (bucket.revenue.gt(0)) {
        positiveChannelRevSum = positiveChannelRevSum.plus(bucket.revenue);
      }
    }

    const channelBreakdown: ChannelBreakdownDTO[] = SALE_CHANNELS.map(
      (channel) => {
        const bucket = channelAcc.get(channel)!;
        const profit = bucket.revenue.minus(bucket.cogs).toDecimalPlaces(2);
        const marginPct = bucket.revenue.gt(0)
          ? profit.div(bucket.revenue).mul(100).toDecimalPlaces(2)
          : new Decimal(0);
        const revenuePct =
          bucket.revenue.gt(0) && positiveChannelRevSum.gt(0)
            ? bucket.revenue
                .div(positiveChannelRevSum)
                .mul(100)
                .toDecimalPlaces(1)
            : new Decimal(0);
        return {
          channel,
          transactionCount: bucket.transactions,
          netRevenue: bucket.revenue.toFixed(2),
          estimatedCogs: bucket.cogs.toFixed(2),
          grossProfit: profit.toFixed(2),
          marginPct: marginPct.toFixed(2),
          revenuePct: revenuePct.toFixed(1),
        };
      },
    );

    // Hitung proporsi hanya dari metode pembayaran yang bernilai positif agar persentase tidak negatif
    let positivePaymentsSum = new Decimal(0);
    for (const bucket of paymentAcc.values()) {
      if (bucket.amount.gt(0)) {
        positivePaymentsSum = positivePaymentsSum.plus(bucket.amount);
      }
    }

    const paymentBreakdown: PaymentMethodBreakdownDTO[] = PAYMENT_METHODS.map(
      (method) => {
        const bucket = paymentAcc.get(method)!;
        const pct =
          bucket.amount.gt(0) && positivePaymentsSum.gt(0)
            ? bucket.amount
                .div(positivePaymentsSum)
                .mul(100)
                .toDecimalPlaces(1)
            : new Decimal(0);
        return {
          method,
          transactionCount: bucket.saleIds.size,
          totalAmount: bucket.amount.toFixed(2),
          refundAmount: bucket.refundAmount.toFixed(2),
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

    const transactionsTotal = sales.length;
    const transactionsTruncated =
      params.maxTransactions !== undefined &&
      transactionsTotal > params.maxTransactions;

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
        taxTotal: taxTotal.toFixed(2),
        returnsTotal: returnsTotal.toFixed(2),
        deliveryFeeTotal: deliveryFeeTotal.toFixed(2),
        netRevenue: netRevenue.toFixed(2),
        estimatedCogs: estimatedCogs.toFixed(2),
        grossProfit: grossProfit.toFixed(2),
        grossMarginPct: grossMarginPct.toFixed(2),
        averageOrderValue: averageOrderValue.toFixed(2),
        shortageSalesCount,
      },
      channelBreakdown,
      paymentBreakdown,
      dailySeries,
      topProducts,
      cashierPerformance,
      transactions,
      transactionsTruncated,
      transactionsTotal,
    };
  },

  async getInventoryReport(params: {
    tenantId: string;
    tenantName: string;
    storeId: string;
    storeCode: string;
    storeName: string;
    scope: ReportScope;
    deadStockDays: DeadStockDaysOption;
  }): Promise<InventoryReportDTO> {
    const storeScopeFilter =
      params.scope === "CURRENT_STORE" ? { storeId: params.storeId } : {};

    const [products, balances, lastSoldRows] = await Promise.all([
      prisma.product.findMany({
        where: {
          tenantId: params.tenantId,
          isActive: true,
        },
        select: {
          id: true,
          sku: true,
          name: true,
          category: true,
          baseUnit: true,
          costPrice: true,
          baseSellPrice: true,
          minStockAlert: true,
        },
        orderBy: [{ name: "asc" }],
      }),
      prisma.stockBalance.findMany({
        where: {
          tenantId: params.tenantId,
          ...storeScopeFilter,
        },
        select: {
          productId: true,
          qtyOnHand: true,
          reservedQty: true,
        },
      }),
      params.scope === "CURRENT_STORE"
        ? prisma.$queryRaw<
            Array<{ productId: string; lastSoldAt: Date | string | null }>
          >`
            SELECT si.productId AS productId, MAX(s.soldAt) AS lastSoldAt
            FROM sale_items si
            INNER JOIN sales s ON s.id = si.saleId
            WHERE si.tenantId = ${params.tenantId}
              AND si.storeId = ${params.storeId}
              AND s.tenantId = ${params.tenantId}
              AND s.status <> 'VOIDED'
            GROUP BY si.productId
          `
        : prisma.$queryRaw<
            Array<{ productId: string; lastSoldAt: Date | string | null }>
          >`
            SELECT si.productId AS productId, MAX(s.soldAt) AS lastSoldAt
            FROM sale_items si
            INNER JOIN sales s ON s.id = si.saleId
            WHERE si.tenantId = ${params.tenantId}
              AND s.tenantId = ${params.tenantId}
              AND s.status <> 'VOIDED'
            GROUP BY si.productId
          `,
    ]);

    const balanceMap = new Map<
      string,
      { qtyOnHand: Decimal; reservedQty: Decimal }
    >();
    for (const b of balances) {
      const existing = balanceMap.get(b.productId) ?? {
        qtyOnHand: new Decimal(0),
        reservedQty: new Decimal(0),
      };
      existing.qtyOnHand = existing.qtyOnHand.plus(
        new Decimal(b.qtyOnHand.toString()),
      );
      existing.reservedQty = existing.reservedQty.plus(
        new Decimal(b.reservedQty.toString()),
      );
      balanceMap.set(b.productId, existing);
    }

    const lastSoldMap = new Map<string, Date>();
    for (const row of lastSoldRows) {
      if (!row.lastSoldAt) continue;
      const parsedDate =
        row.lastSoldAt instanceof Date
          ? row.lastSoldAt
          : new Date(row.lastSoldAt);
      if (!Number.isNaN(parsedDate.getTime())) {
        lastSoldMap.set(row.productId, parsedDate);
      }
    }

    const now = nowUtc();

    return computeInventoryValuationReport({
      meta: {
        tenantName: params.tenantName,
        scope: params.scope,
        storeCode: params.scope === "CURRENT_STORE" ? params.storeCode : null,
        storeName:
          params.scope === "CURRENT_STORE"
            ? `[${params.storeCode}] ${params.storeName}`
            : "Semua Cabang (Gabungan)",
        deadStockDays: params.deadStockDays,
        generatedAtJakarta: formatJakartaDateTime(now),
      },
      items: products.map((p) => {
        const bal = balanceMap.get(p.id);
        const lastSoldAt = lastSoldMap.get(p.id) ?? null;
        return {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          baseUnit: p.baseUnit,
          costPrice: p.costPrice.toString(),
          baseSellPrice: p.baseSellPrice.toString(),
          minStockAlert: p.minStockAlert.toString(),
          qtyOnHand: bal ? bal.qtyOnHand.toFixed(3) : "0.000",
          reservedQty: bal ? bal.reservedQty.toFixed(3) : "0.000",
          lastSoldAt,
          lastSoldAtJakarta: lastSoldAt ? formatJakartaDateTime(lastSoldAt) : null,
        };
      }),
      now,
    });
  },
};
