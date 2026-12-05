import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import { nowUtc } from "@/lib/date";
import {
  customerRepository,
  serializeCustomer,
} from "@/server/repositories/customer.repository";
import { productRepository } from "@/server/repositories/product.repository";
import type { CustomerDTO } from "@/types/customer";
import type { ProductCatalogItemDTO } from "@/types/inventory";
import type { SyncPullResponseDTO } from "@/types/sync";

type SyncProductWithRelations = Prisma.ProductGetPayload<{
  include: {
    units: true;
    priceTiers: true;
    stockBalances: true;
  };
}>;

function serializeSyncProduct(
  product: SyncProductWithRelations,
  storeId: string,
): ProductCatalogItemDTO {
  const storeStock =
    product.stockBalances.find((sb) => sb.storeId === storeId) ?? null;

  return {
    id: product.id,
    sku: product.sku,
    barcode: product.barcode,
    name: product.name,
    category: product.category,
    description: product.description,
    imageUrl: product.imageUrl,
    isOnlineVisible: product.isOnlineVisible,
    baseUnit: product.baseUnit,
    isWeighable: product.isWeighable,
    costPrice: product.costPrice.toFixed(2),
    baseSellPrice: product.baseSellPrice.toFixed(2),
    minStockAlert: product.minStockAlert.toFixed(3),
    isActive: product.isActive,
    version: product.version,
    updatedAt: product.updatedAt.toISOString(),
    units: product.units
      .filter((u) => u.isActive)
      .sort((a, b) =>
        new Decimal(a.factorToBase.toString()).comparedTo(
          new Decimal(b.factorToBase.toString()),
        ),
      )
      .map((u) => ({
        id: u.id,
        productId: u.productId,
        unitName: u.unitName,
        barcode: u.barcode,
        factorToBase: u.factorToBase.toFixed(3),
        sellPrice: u.sellPrice.toFixed(2),
        isBaseUnit: u.isBaseUnit,
        isDefaultSaleUnit: u.isDefaultSaleUnit,
        isActive: u.isActive,
      })),
    priceTiers: product.priceTiers
      .filter((t) => t.isActive && (!t.storeId || t.storeId === storeId))
      .sort((a, b) =>
        new Decimal(a.minQty.toString()).comparedTo(
          new Decimal(b.minQty.toString()),
        ),
      )
      .map((t) => ({
        id: t.id,
        storeId: t.storeId,
        productId: t.productId,
        productUnitId: t.productUnitId,
        minQty: t.minQty.toFixed(3),
        maxQty: t.maxQty ? t.maxQty.toFixed(3) : null,
        price: t.price.toFixed(2),
        tierLabel: t.tierLabel,
        isActive: t.isActive,
      })),
    stockBalance: storeStock
      ? {
          id: storeStock.id,
          storeId: storeStock.storeId,
          productId: storeStock.productId,
          qtyOnHand: storeStock.qtyOnHand.toFixed(3),
          reservedQty: storeStock.reservedQty.toFixed(3),
          hasShortage: storeStock.hasShortage,
          version: storeStock.version,
          updatedAt: storeStock.updatedAt.toISOString(),
        }
      : null,
  };
}

function extractProductIdFromChange(
  entityType: string,
  entityId: string,
  payloadRaw: string,
): string | null {
  if (entityType === "PRODUCT") return entityId;
  try {
    const parsed = JSON.parse(payloadRaw) as { productId?: unknown };
    if (typeof parsed.productId === "string" && parsed.productId.length > 0) {
      return parsed.productId;
    }
  } catch {
    return null;
  }
  return null;
}

export const syncRepository = {
  async pullChanges(params: {
    tenantId: string;
    storeId: string;
    storeCode: string;
    cursor: string;
    limit: number;
  }): Promise<SyncPullResponseDTO> {
    const now = nowUtc();
    const parsedCursor = BigInt(params.cursor);

    const maxAgg = await prisma.syncChange.aggregate({
      where: { tenantId: params.tenantId },
      _max: { cursorSeq: true },
    });
    const maxCursor = maxAgg._max.cursorSeq ?? BigInt(0);

    // Mode 1: Full Bootstrap (cursor = 0 atau terminal baru)
    if (parsedCursor === BigInt(0)) {
      const [products, customers] = await Promise.all([
        productRepository.listByTenantAndStore({
          tenantId: params.tenantId,
          storeId: params.storeId,
          includeInactive: false,
        }),
        customerRepository.listByTenant({
          tenantId: params.tenantId,
          includeInactive: false,
        }),
      ]);

      return {
        mode: "FULL_BOOTSTRAP",
        tenantId: params.tenantId,
        storeId: params.storeId,
        storeCode: params.storeCode,
        cursor: "0",
        latestCursor: maxCursor.toString(),
        hasMore: false,
        changedCount: products.length + customers.length,
        serverTimeUtc: now.toISOString(),
        products,
        customers,
        deletedProductIds: [],
        deletedCustomerIds: [],
      };
    }

    // Mode 2: Incremental Delta Pull berdasarkan cursorSeq
    const rows = await prisma.syncChange.findMany({
      where: {
        tenantId: params.tenantId,
        cursorSeq: { gt: parsedCursor },
        OR: [{ storeId: null }, { storeId: params.storeId }],
      },
      orderBy: { cursorSeq: "asc" },
      take: params.limit + 1,
    });

    const hasMore = rows.length > params.limit;
    const batch = hasMore ? rows.slice(0, params.limit) : rows;
    const latestCursor =
      batch.length > 0
        ? batch[batch.length - 1].cursorSeq.toString()
        : params.cursor;

    const affectedProductIds = new Set<string>();
    const affectedCustomerIds = new Set<string>();

    for (const row of batch) {
      if (
        row.entityType === "PRODUCT" ||
        row.entityType === "PRODUCT_UNIT" ||
        row.entityType === "PRICE_TIER" ||
        row.entityType === "STOCK_BALANCE"
      ) {
        const pid = extractProductIdFromChange(
          row.entityType,
          row.entityId,
          row.payload,
        );
        if (pid) affectedProductIds.add(pid);
      } else if (row.entityType === "CUSTOMER") {
        affectedCustomerIds.add(row.entityId);
      }
    }

    const hydratedProducts: ProductCatalogItemDTO[] = [];
    const deletedProductIds: string[] = [];
    const hydratedCustomers: CustomerDTO[] = [];
    const deletedCustomerIds: string[] = [];

    const [activeProducts, activeCustomers] = await Promise.all([
      affectedProductIds.size > 0
        ? prisma.product.findMany({
            where: {
              tenantId: params.tenantId,
              id: { in: Array.from(affectedProductIds) },
              isActive: true,
            },
            include: {
              units: { where: { isActive: true } },
              priceTiers: {
                where: {
                  isActive: true,
                  OR: [{ storeId: null }, { storeId: params.storeId }],
                },
              },
              stockBalances: {
                where: { storeId: params.storeId },
              },
            },
          })
        : Promise.resolve([]),
      affectedCustomerIds.size > 0
        ? prisma.customer.findMany({
            where: {
              tenantId: params.tenantId,
              id: { in: Array.from(affectedCustomerIds) },
              isActive: true,
            },
          })
        : Promise.resolve([]),
    ]);

    if (affectedProductIds.size > 0) {
      const activeProductMap = new Map(
        activeProducts.map((p) => [
          p.id,
          serializeSyncProduct(p, params.storeId),
        ]),
      );
      for (const pid of affectedProductIds) {
        const found = activeProductMap.get(pid);
        if (found) {
          hydratedProducts.push(found);
        } else {
          deletedProductIds.push(pid);
        }
      }
    }

    if (affectedCustomerIds.size > 0) {
      const activeCustomerMap = new Map(
        activeCustomers.map((c) => [c.id, serializeCustomer(c)]),
      );
      for (const cid of affectedCustomerIds) {
        const found = activeCustomerMap.get(cid);
        if (found) {
          hydratedCustomers.push(found);
        } else {
          deletedCustomerIds.push(cid);
        }
      }
    }

    return {
      mode: "DELTA",
      tenantId: params.tenantId,
      storeId: params.storeId,
      storeCode: params.storeCode,
      cursor: params.cursor,
      latestCursor,
      hasMore,
      changedCount: batch.length,
      serverTimeUtc: now.toISOString(),
      products: hydratedProducts,
      customers: hydratedCustomers,
      deletedProductIds,
      deletedCustomerIds,
    };
  },
};
