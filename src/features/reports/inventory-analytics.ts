import Decimal from "decimal.js";
import type {
  DeadStockDaysOption,
  InventoryCategoryValuationDTO,
  InventoryProductValuationRowDTO,
  InventoryReportDTO,
  InventoryReportSummaryDTO,
  ReportScope,
} from "@/types/report";

export const DEAD_STOCK_DAY_OPTIONS: readonly DeadStockDaysOption[] = [30, 60, 90];

export interface InventoryAnalyticsProductInput {
  productId: string;
  sku: string;
  name: string;
  category: string;
  baseUnit: string;
  costPrice: string;
  baseSellPrice: string;
  minStockAlert: string;
  qtyOnHand: string;
  reservedQty: string;
  lastSoldAt: Date | null;
  lastSoldAtJakarta: string | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function computeInventoryValuationReport(params: {
  meta: {
    tenantName: string;
    scope: ReportScope;
    storeCode: string | null;
    storeName: string;
    deadStockDays: DeadStockDaysOption;
    generatedAtJakarta: string;
  };
  items: InventoryAnalyticsProductInput[];
  now?: Date;
}): InventoryReportDTO {
  const now = params.now ?? new Date();
  const deadStockDays = params.meta.deadStockDays;

  let productsWithStockCount = 0;
  let totalPositiveStockValue = new Decimal(0);
  let totalFreeStockValue = new Decimal(0);
  let totalReservedStockValue = new Decimal(0);
  let lowStockCount = 0;
  let shortageCount = 0;
  let deadStockCount = 0;
  let deadStockValue = new Decimal(0);

  const categoryAcc = new Map<
    string,
    {
      category: string;
      productCount: number;
      totalQtyBase: Decimal;
      stockValue: Decimal;
      freeStockValue: Decimal;
      reservedStockValue: Decimal;
      deadStockCount: number;
      deadStockValue: Decimal;
    }
  >();

  const rows: InventoryProductValuationRowDTO[] = [];

  for (const item of params.items) {
    const qtyOnHand = new Decimal(item.qtyOnHand);
    const reservedQty = Decimal.max(new Decimal(0), new Decimal(item.reservedQty));
    const availableQty = qtyOnHand.minus(reservedQty);
    const costPrice = Decimal.max(new Decimal(0), new Decimal(item.costPrice));
    const baseSellPrice = Decimal.max(new Decimal(0), new Decimal(item.baseSellPrice));
    const minStockAlert = Decimal.max(new Decimal(0), new Decimal(item.minStockAlert));

    const positiveQty = Decimal.max(new Decimal(0), qtyOnHand);
    const effectiveReservedQty = Decimal.min(positiveQty, reservedQty);

    const stockValue = positiveQty
      .mul(costPrice)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const reservedStockValue = effectiveReservedQty
      .mul(costPrice)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const freeStockValue = Decimal.max(
      new Decimal(0),
      stockValue.minus(reservedStockValue),
    ).toDecimalPlaces(2);

    const isShortage = qtyOnHand.lt(0);
    const isLowStock =
      isShortage || (minStockAlert.gt(0) && availableQty.lte(minStockAlert));

    const daysSinceLastSale = item.lastSoldAt
      ? Math.max(0, Math.floor((now.getTime() - item.lastSoldAt.getTime()) / MS_PER_DAY))
      : null;

    const isDeadStock =
      qtyOnHand.gt(0) &&
      (daysSinceLastSale === null || daysSinceLastSale >= deadStockDays);

    if (qtyOnHand.gt(0)) {
      productsWithStockCount++;
    }
    if (isShortage) {
      shortageCount++;
    }
    if (isLowStock) {
      lowStockCount++;
    }
    if (isDeadStock) {
      deadStockCount++;
      deadStockValue = deadStockValue.plus(stockValue);
    }

    totalPositiveStockValue = totalPositiveStockValue.plus(stockValue);
    totalFreeStockValue = totalFreeStockValue.plus(freeStockValue);
    totalReservedStockValue = totalReservedStockValue.plus(reservedStockValue);

    const categoryKey = item.category.trim() || "UMUM";
    const cat = categoryAcc.get(categoryKey) ?? {
      category: categoryKey,
      productCount: 0,
      totalQtyBase: new Decimal(0),
      stockValue: new Decimal(0),
      freeStockValue: new Decimal(0),
      reservedStockValue: new Decimal(0),
      deadStockCount: 0,
      deadStockValue: new Decimal(0),
    };
    cat.productCount++;
    cat.totalQtyBase = cat.totalQtyBase.plus(qtyOnHand);
    cat.stockValue = cat.stockValue.plus(stockValue);
    cat.freeStockValue = cat.freeStockValue.plus(freeStockValue);
    cat.reservedStockValue = cat.reservedStockValue.plus(reservedStockValue);
    if (isDeadStock) {
      cat.deadStockCount++;
      cat.deadStockValue = cat.deadStockValue.plus(stockValue);
    }
    categoryAcc.set(categoryKey, cat);

    rows.push({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      category: categoryKey,
      baseUnit: item.baseUnit,
      costPrice: costPrice.toFixed(2),
      baseSellPrice: baseSellPrice.toFixed(2),
      minStockAlert: minStockAlert.toFixed(3),
      qtyOnHand: qtyOnHand.toFixed(3),
      reservedQty: reservedQty.toFixed(3),
      availableQty: availableQty.toFixed(3),
      stockValue: stockValue.toFixed(2),
      freeStockValue: freeStockValue.toFixed(2),
      reservedStockValue: reservedStockValue.toFixed(2),
      isLowStock,
      isShortage,
      lastSoldAt: item.lastSoldAt ? item.lastSoldAt.toISOString() : null,
      lastSoldAtJakarta: item.lastSoldAtJakarta,
      daysSinceLastSale,
      isDeadStock,
    });
  }

  const byCategory: InventoryCategoryValuationDTO[] = Array.from(categoryAcc.values())
    .sort((a, b) => {
      const cmp = b.stockValue.comparedTo(a.stockValue);
      return cmp !== 0 ? cmp : a.category.localeCompare(b.category);
    })
    .map((c) => {
      const valuePct = totalPositiveStockValue.gt(0)
        ? c.stockValue.div(totalPositiveStockValue).mul(100).toDecimalPlaces(1)
        : new Decimal(0);
      return {
        category: c.category,
        productCount: c.productCount,
        totalQtyBase: c.totalQtyBase.toFixed(3),
        stockValue: c.stockValue.toFixed(2),
        freeStockValue: c.freeStockValue.toFixed(2),
        reservedStockValue: c.reservedStockValue.toFixed(2),
        deadStockCount: c.deadStockCount,
        deadStockValue: c.deadStockValue.toFixed(2),
        valuePct: valuePct.toFixed(1),
      };
    });

  const products = [...rows].sort((a, b) => {
    const cmp = new Decimal(b.stockValue).comparedTo(new Decimal(a.stockValue));
    return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
  });

  const lowStockItems = rows
    .filter((r) => r.isLowStock)
    .sort((a, b) => {
      if (a.isShortage !== b.isShortage) return a.isShortage ? -1 : 1;
      const cmp = new Decimal(a.availableQty).comparedTo(new Decimal(b.availableQty));
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
    });

  const deadStockItems = rows
    .filter((r) => r.isDeadStock)
    .sort((a, b) => {
      const cmp = new Decimal(b.stockValue).comparedTo(new Decimal(a.stockValue));
      if (cmp !== 0) return cmp;
      const aDays = a.daysSinceLastSale ?? Number.MAX_SAFE_INTEGER;
      const bDays = b.daysSinceLastSale ?? Number.MAX_SAFE_INTEGER;
      return bDays - aDays;
    });

  const summary: InventoryReportSummaryDTO = {
    totalActiveProducts: params.items.length,
    productsWithStockCount,
    totalPositiveStockValue: totalPositiveStockValue.toFixed(2),
    totalFreeStockValue: totalFreeStockValue.toFixed(2),
    totalReservedStockValue: totalReservedStockValue.toFixed(2),
    lowStockCount,
    shortageCount,
    deadStockCount,
    deadStockValue: deadStockValue.toFixed(2),
  };

  return {
    meta: params.meta,
    summary,
    byCategory,
    lowStockItems,
    deadStockItems,
    products,
  };
}
