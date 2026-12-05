import { describe, expect, it } from "vitest";
import {
  applyOptimisticStockDeduction,
  buildScopeKey,
  mergeCatalogDelta,
} from "@/features/sync/offline-db";
import {
  syncPullQuerySchema,
  syncPushBodySchema,
} from "@/features/sync/schemas";
import type { ProductCatalogItemDTO } from "@/types/inventory";
import type { SyncPullResponseDTO } from "@/types/sync";

function makeProduct(id: string, name: string, qty: string): ProductCatalogItemDTO {
  return {
    id,
    sku: `SKU-${id}`,
    barcode: null,
    name,
    category: "Sembako",
    description: null,
    imageUrl: null,
    isOnlineVisible: true,
    baseUnit: "PCS",
    isWeighable: false,
    costPrice: "2500.00",
    baseSellPrice: "3500.00",
    minStockAlert: "5.000",
    isActive: true,
    version: 1,
    updatedAt: "2026-11-28T00:00:00.000Z",
    units: [],
    priceTiers: [],
    stockBalance: {
      id: `sb-${id}`,
      storeId: "store-1",
      productId: id,
      qtyOnHand: qty,
      reservedQty: "0.000",
      hasShortage: Number(qty) < 0,
      version: 1,
      updatedAt: "2026-11-28T00:00:00.000Z",
    },
  };
}

describe("Offline-First Sync Schemas & Local Cache Helpers", () => {
  it("validates syncPullQuerySchema cursor and limit bounds", () => {
    expect(syncPullQuerySchema.parse({})).toEqual({ cursor: "0", limit: 250 });
    expect(syncPullQuerySchema.safeParse({ cursor: "1250", limit: "100" }).success).toBe(true);
    expect(syncPullQuerySchema.safeParse({ cursor: "-5" }).success).toBe(false);
    expect(syncPullQuerySchema.safeParse({ cursor: "abc" }).success).toBe(false);
  });

  it("validates syncPushBodySchema batch operations", () => {
    const valid = syncPushBodySchema.safeParse({
      operations: [
        {
          operationId: "11111111-1111-4111-8111-111111111111",
          operationType: "SALE_CREATE",
          clientCreatedAt: "2026-11-28T10:00:00.000Z",
          payload: {
            items: [
              {
                productId: "22222222-2222-4222-8222-222222222222",
                productUnitId: "33333333-3333-4333-8333-333333333333",
                qty: "2",
              },
            ],
            payments: [{ paymentMethod: "CASH", amount: "10000" }],
          },
        },
      ],
    });
    expect(valid.success).toBe(true);

    expect(syncPushBodySchema.safeParse({ operations: [] }).success).toBe(false);
  });

  it("merges delta upserts and deletions deterministically into cached catalog", () => {
    const initial = {
      products: [
        makeProduct("p1", "Beras 5Kg", "20.000"),
        makeProduct("p2", "Gula 1Kg", "15.000"),
      ],
      customers: [],
    };

    const delta: SyncPullResponseDTO = {
      mode: "DELTA",
      tenantId: "t1",
      storeId: "store-1",
      storeCode: "PST",
      cursor: "10",
      latestCursor: "15",
      hasMore: false,
      changedCount: 3,
      serverTimeUtc: "2026-11-28T10:00:00.000Z",
      products: [
        makeProduct("p1", "Beras 5Kg Premium", "18.000"),
        makeProduct("p3", "Minyak 1L", "30.000"),
      ],
      customers: [],
      deletedProductIds: ["p2"],
      deletedCustomerIds: [],
    };

    const merged = mergeCatalogDelta(initial, delta);
    expect(merged.products.map((p) => p.id)).toEqual(["p1", "p3"]);
    expect(merged.products[0].name).toBe("Beras 5Kg Premium");
    expect(merged.products[0].stockBalance?.qtyOnHand).toBe("18.000");
  });

  it("deducts local stock optimistically and flags shortage when negative", () => {
    const initial = [makeProduct("p1", "Indomie", "5.000")];
    const after = applyOptimisticStockDeduction(initial, [
      { productId: "p1", qtyBase: "3.000" },
      { productId: "p1", qtyBase: "4.000" },
    ]);

    expect(after[0].stockBalance?.qtyOnHand).toBe("-2.000");
    expect(after[0].stockBalance?.hasShortage).toBe(true);
  });

  it("scopes offline cache and outbox keys per userId while staying backward-compatible", () => {
    expect(buildScopeKey("t1", "s1", "u1")).toBe("t1:s1:u1");
    expect(buildScopeKey("t1", "s1", "u2")).toBe("t1:s1:u2");
    expect(buildScopeKey("t1", "s1", "u1")).not.toBe(
      buildScopeKey("t1", "s1", "u2"),
    );
    expect(buildScopeKey("t1", "s1")).toBe("t1:s1");
  });
});
