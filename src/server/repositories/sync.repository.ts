import { prisma } from "@/infrastructure/database/prisma";
import { nowUtc } from "@/lib/date";
import { customerRepository } from "@/server/repositories/customer.repository";
import { productRepository } from "@/server/repositories/product.repository";
import type { CustomerDTO } from "@/types/customer";
import type { ProductCatalogItemDTO } from "@/types/inventory";
import type { SyncPullResponseDTO } from "@/types/sync";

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

    if (affectedProductIds.size > 0) {
      const results = await Promise.all(
        Array.from(affectedProductIds).map(async (pid) => ({
          pid,
          item: await productRepository.findById(
            params.tenantId,
            params.storeId,
            pid,
          ),
        })),
      );
      for (const { pid, item } of results) {
        if (!item || !item.isActive) {
          deletedProductIds.push(pid);
        } else {
          hydratedProducts.push(item);
        }
      }
    }

    const hydratedCustomers: CustomerDTO[] = [];
    const deletedCustomerIds: string[] = [];

    if (affectedCustomerIds.size > 0) {
      const allActiveCustomers = await customerRepository.listByTenant({
        tenantId: params.tenantId,
        includeInactive: false,
      });
      const activeMap = new Map(allActiveCustomers.map((c) => [c.id, c]));
      for (const cid of affectedCustomerIds) {
        const found = activeMap.get(cid);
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
