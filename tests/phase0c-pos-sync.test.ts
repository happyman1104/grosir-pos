import Decimal from "decimal.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateCartLine } from "@/features/pos/calculations";
import { calculatePartialReturn } from "@/features/pos/returns";
import {
  offlineDb,
  type OfflineCatalogCache,
  type OfflineSaleQueueItem,
} from "@/features/sync/offline-db";
import { syncCatalogPull, syncOutboxPush } from "@/features/sync/sync-client";
import { mergeDuplicateSaleItems } from "@/server/repositories/sale.repository";
import type { VerifiedAuthContext } from "@/types/auth";
import type { SyncPullResponseDTO, SyncPushResponseDTO } from "@/types/sync";

function makeAuth(): VerifiedAuthContext {
  return {
    user: {
      id: "user-1",
      fullName: "Kasir Uji",
      email: "kasir@uji.test",
    },
    role: "CASHIER",
    tenant: {
      id: "tenant-1",
      name: "Toko Grosir Uji",
      slug: "toko-grosir-uji",
      businessType: "GROSIR",
      stockPolicy: "ALLOW_NEGATIVE_WITH_FLAG",
    },
    store: {
      id: "store-1",
      code: "PST",
      name: "Cabang Pusat",
      isMain: true,
    },
    device: {
      id: "dev-1",
      storeId: "store-1",
      deviceCode: "KSR-01",
      deviceName: "Kasir 1",
      lastSeenAt: null,
      isActive: true,
    },
    canSwitchStore: false,
    availableStores: [
      { id: "store-1", code: "PST", name: "Cabang Pusat", isMain: true },
    ],
    memberships: [],
  };
}

function makePendingOutboxItem(index: number): OfflineSaleQueueItem {
  const opId = `op-${String(index).padStart(3, "0")}`;
  const createdAt = new Date(Date.UTC(2026, 11, 5, 1, 0, index)).toISOString();
  return {
    operationId: opId,
    scopeKey: "tenant-1:store-1:user-1",
    localReceiptNumber: `OFFLINE-PST-KSR01-${index}`,
    status: "PENDING",
    attempts: 0,
    lastError: null,
    createdAt,
    createdAtJakarta: "05/12/2026 08:00 WIB",
    payload: {
      operationId: opId,
      items: [
        {
          productId: "prod-1",
          productUnitId: "unit-1",
          qty: "1",
          discountAmount: "0",
        },
      ],
      discountTotal: "0",
      taxTotal: "0",
      payments: [{ paymentMethod: "CASH", amount: "10000" }],
    },
    previewSale: {
      id: opId,
      storeId: "store-1",
      storeCode: "PST",
      storeName: "Cabang Pusat",
      deviceId: "dev-1",
      deviceCode: "KSR-01",
      deviceName: "Kasir 1",
      shiftId: null,
      cashierUserId: "user-1",
      cashierName: "Kasir Uji",
      customerId: null,
      customerName: null,
      receiptNumber: `OFFLINE-PST-KSR01-${index}`,
      status: "COMPLETED",
      paymentStatus: "PAID",
      subtotal: "10000.00",
      discountTotal: "0.00",
      taxTotal: "0.00",
      deliveryFee: "0.00",
      grandTotal: "10000.00",
      returnedTotal: "0.00",
      netGrandTotal: "10000.00",
      paidTotal: "10000.00",
      changeTotal: "0.00",
      hasStockShortage: false,
      notes: null,
      soldAt: createdAt,
      soldAtJakarta: "05/12/2026 08:00 WIB",
      items: [
        {
          id: `${opId}-item-0`,
          productId: "prod-1",
          productUnitId: "unit-1",
          productNameSnapshot: "Beras 5kg",
          skuSnapshot: "BRS-5",
          unitNameSnapshot: "Sak",
          factorToBaseSnapshot: "1.000",
          qty: "1.000",
          qtyBase: "1.000",
          returnedQty: "0.000",
          remainingQty: "1.000",
          unitPriceSnapshot: "10000.00",
          costPriceSnapshot: "8000.00",
          discountAmount: "0.00",
          lineTotal: "10000.00",
        },
      ],
      payments: [
        {
          id: `${opId}-pay-0`,
          paymentMethod: "CASH",
          amount: "10000.00",
          referenceNo: null,
          paidAt: createdAt,
          paidAtJakarta: "05/12/2026 08:00 WIB",
        },
      ],
      returns: [],
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("calculatePartialReturn dengan baris terakhir gratis (diskon 100%)", () => {
  it("mendistribusikan delta pembulatan positif ke baris berbayar tanpa memberi dana bayangan ke baris gratis terakhir", () => {
    // Subtotal 300.00, diskon order 100.00 -> grandTotal 200.00 (scale = 2/3)
    // Line A: 100 * 2/3 = 66.67, Line B: 100 * 2/3 = 66.67 -> sudah diretur 66.67 + 66.67 = 133.34
    // Sisa maxRemainingRefundable = 66.66, tapi Line C (100 * 2/3) dibulatkan ke 66.67 -> delta = -0.01
    // Uji kasus positif: 3 item berbayar dibulatkan turun:
    // Subtotal 300.00, grandTotal 100.00 (scale = 1/3).
    // Line 1: 100 -> 33.33, Line 2: 100 -> 33.33, Line 3: 100 -> 33.33 (total 99.99), Line 4 gratis: 0.00
    // Full return -> maxRemainingRefundable = 100.00, delta = +0.01 harus masuk ke Line 3, BUKAN Line 4!
    const result = calculatePartialReturn({
      saleSubtotal: "300.00",
      saleGrandTotal: "100.00",
      previousRefundTotal: "0.00",
      saleItems: [
        {
          saleItemId: "item-1",
          productId: "p-1",
          productNameSnapshot: "Item 1",
          skuSnapshot: "SKU-1",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "100.00",
          costPriceSnapshot: "50.00",
          lineTotal: "100.00",
          alreadyReturnedQty: "0",
        },
        {
          saleItemId: "item-2",
          productId: "p-2",
          productNameSnapshot: "Item 2",
          skuSnapshot: "SKU-2",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "100.00",
          costPriceSnapshot: "50.00",
          lineTotal: "100.00",
          alreadyReturnedQty: "0",
        },
        {
          saleItemId: "item-3",
          productId: "p-3",
          productNameSnapshot: "Item 3",
          skuSnapshot: "SKU-3",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "100.00",
          costPriceSnapshot: "50.00",
          lineTotal: "100.00",
          alreadyReturnedQty: "0",
        },
        {
          saleItemId: "item-free",
          productId: "p-free",
          productNameSnapshot: "Bonus Promo 100%",
          skuSnapshot: "SKU-FREE",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "50.00",
          costPriceSnapshot: "20.00",
          lineTotal: "0.00",
          alreadyReturnedQty: "0",
        },
      ],
      requestedItems: [
        { saleItemId: "item-1", qty: "1" },
        { saleItemId: "item-2", qty: "1" },
        { saleItemId: "item-3", qty: "1" },
        { saleItemId: "item-free", qty: "1" },
      ],
    });

    const freeLine = result.items.find((i) => i.saleItemId === "item-free")!;
    const item3Line = result.items.find((i) => i.saleItemId === "item-3")!;
    const sumLines = result.items.reduce(
      (acc, line) => acc.plus(line.refundAmount),
      new Decimal(0),
    );

    expect(result.isFullRemainingReturn).toBe(true);
    expect(freeLine.refundAmount.toFixed(2)).toBe("0.00");
    expect(item3Line.refundAmount.toFixed(2)).toBe("33.34");
    expect(result.refundTotal.toFixed(2)).toBe("100.00");
    expect(sumLines.toFixed(2)).toBe(result.refundTotal.toFixed(2));
  });

  it("mendistribusikan delta pembulatan negatif ke baris berbayar agar sum(items.refundAmount) === refundTotal saat baris terakhir gratis", () => {
    // Subtotal 300.00, grandTotal 200.00 (scale = 2/3).
    // Line 1: 66.67, Line 2: 66.67, Line 3: 66.67 (sum = 200.01 > 200.00), Line 4 gratis: 0.00
    // Delta = -0.01 harus mengurangi Line 3 menjadi 66.66 dan Line 4 tetap 0.00.
    const result = calculatePartialReturn({
      saleSubtotal: "300.00",
      saleGrandTotal: "200.00",
      previousRefundTotal: "0.00",
      saleItems: [
        {
          saleItemId: "item-1",
          productId: "p-1",
          productNameSnapshot: "Item 1",
          skuSnapshot: "SKU-1",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "100.00",
          costPriceSnapshot: "50.00",
          lineTotal: "100.00",
          alreadyReturnedQty: "0",
        },
        {
          saleItemId: "item-2",
          productId: "p-2",
          productNameSnapshot: "Item 2",
          skuSnapshot: "SKU-2",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "100.00",
          costPriceSnapshot: "50.00",
          lineTotal: "100.00",
          alreadyReturnedQty: "0",
        },
        {
          saleItemId: "item-3",
          productId: "p-3",
          productNameSnapshot: "Item 3",
          skuSnapshot: "SKU-3",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "100.00",
          costPriceSnapshot: "50.00",
          lineTotal: "100.00",
          alreadyReturnedQty: "0",
        },
        {
          saleItemId: "item-free",
          productId: "p-free",
          productNameSnapshot: "Bonus Gratis",
          skuSnapshot: "SKU-FREE",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "50.00",
          costPriceSnapshot: "20.00",
          lineTotal: "0.00",
          alreadyReturnedQty: "0",
        },
      ],
      requestedItems: [
        { saleItemId: "item-1", qty: "1" },
        { saleItemId: "item-2", qty: "1" },
        { saleItemId: "item-3", qty: "1" },
        { saleItemId: "item-free", qty: "1" },
      ],
    });

    const freeLine = result.items.find((i) => i.saleItemId === "item-free")!;
    const item3Line = result.items.find((i) => i.saleItemId === "item-3")!;
    const sumLines = result.items.reduce(
      (acc, line) => acc.plus(line.refundAmount),
      new Decimal(0),
    );

    expect(freeLine.refundAmount.toFixed(2)).toBe("0.00");
    expect(item3Line.refundAmount.toFixed(2)).toBe("66.66");
    expect(result.refundTotal.toFixed(2)).toBe("200.00");
    expect(sumLines.toFixed(2)).toBe(result.refundTotal.toFixed(2));
  });

  it("tetap menjaga refundTotal = 0.00 saat hanya baris gratis 100% yang diretur", () => {
    const result = calculatePartialReturn({
      saleSubtotal: "100.00",
      saleGrandTotal: "100.00",
      previousRefundTotal: "100.00",
      saleItems: [
        {
          saleItemId: "item-paid",
          productId: "p-1",
          productNameSnapshot: "Item Berbayar",
          skuSnapshot: "SKU-1",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "100.00",
          costPriceSnapshot: "50.00",
          lineTotal: "100.00",
          alreadyReturnedQty: "1",
        },
        {
          saleItemId: "item-free",
          productId: "p-free",
          productNameSnapshot: "Bonus Gratis",
          skuSnapshot: "SKU-FREE",
          unitNameSnapshot: "Pcs",
          factorToBaseSnapshot: "1",
          qty: "1",
          unitPriceSnapshot: "50.00",
          costPriceSnapshot: "20.00",
          lineTotal: "0.00",
          alreadyReturnedQty: "0",
        },
      ],
      requestedItems: [{ saleItemId: "item-free", qty: "1" }],
    });

    expect(result.isFullRemainingReturn).toBe(true);
    expect(result.items[0].refundAmount.toFixed(2)).toBe("0.00");
    expect(result.refundTotal.toFixed(2)).toBe("0.00");
  });
});

describe("mergeDuplicateSaleItems untuk mencegah pemecahan baris melewati tier grosir", () => {
  it("menggabungkan baris duplikat (productId, productUnitId) dengan menjumlahkan qty dan discountAmount serta memicu tier grosir", () => {
    const merged = mergeDuplicateSaleItems([
      {
        productId: "prod-mie",
        productUnitId: "unit-dus",
        qty: "3",
        discountAmount: "500",
      },
      {
        productId: "prod-mie",
        productUnitId: "unit-pcs",
        qty: "2",
        discountAmount: "0",
      },
      {
        productId: "prod-mie",
        productUnitId: "unit-dus",
        qty: "2",
        discountAmount: "250.50",
      },
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]).toEqual({
      productId: "prod-mie",
      productUnitId: "unit-dus",
      qty: "5.000",
      discountAmount: "750.50",
    });
    expect(merged[1]).toEqual({
      productId: "prod-mie",
      productUnitId: "unit-pcs",
      qty: "2.000",
      discountAmount: "0.00",
    });

    // Pastikan total qty 5 dus hasil gabungan langsung masuk tier grosir >= 5 dus
    const lineCalc = calculateCartLine({
      product: {
        priceTiers: [
          {
            id: "tier-1",
            storeId: null,
            productId: "prod-mie",
            productUnitId: "unit-dus",
            minQty: "5.000",
            maxQty: null,
            price: "100000.00",
            tierLabel: "Grosir 5+ Dus",
            isActive: true,
          },
        ],
      },
      unit: {
        id: "unit-dus",
        sellPrice: "110000.00",
        factorToBase: "40.000",
      },
      qty: merged[0].qty,
      discountAmount: merged[0].discountAmount,
      storeId: "store-1",
    });

    expect(lineCalc.effectiveUnitPrice.toFixed(2)).toBe("100000.00");
    expect(lineCalc.appliedTierLabel).toBe("Grosir 5+ Dus");
  });
});

describe("syncCatalogPull & syncOutboxPush reliability", () => {
  it("fallback ke FULL_BOOTSTRAP (cursor=0) jika setelah 10 halaman delta hasMore masih true", async () => {
    const auth = makeAuth();
    const initialCache: OfflineCatalogCache = {
      scopeKey: "tenant-1:store-1:user-1",
      auth,
      products: [],
      customers: [],
      cursor: "100",
      lastSyncedAt: "2026-12-05T00:00:00.000Z",
    };

    vi.spyOn(offlineDb, "loadCatalogCache").mockResolvedValue(initialCache);
    const saveSpy = vi
      .spyOn(offlineDb, "saveCatalogCache")
      .mockResolvedValue(undefined);

    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      const isBootstrap = url.includes("cursor=0");
      const data: SyncPullResponseDTO = isBootstrap
        ? {
            mode: "FULL_BOOTSTRAP",
            tenantId: "tenant-1",
            storeId: "store-1",
            storeCode: "PST",
            cursor: "0",
            latestCursor: "9999",
            hasMore: false,
            changedCount: 0,
            serverTimeUtc: "2026-12-05T12:00:00.000Z",
            products: [],
            customers: [],
            deletedProductIds: [],
            deletedCustomerIds: [],
          }
        : {
            mode: "DELTA",
            tenantId: "tenant-1",
            storeId: "store-1",
            storeCode: "PST",
            cursor: String(100 + requestedUrls.length * 250 - 250),
            latestCursor: String(100 + requestedUrls.length * 250),
            hasMore: true,
            changedCount: 250,
            serverTimeUtc: "2026-12-05T12:00:00.000Z",
            products: [],
            customers: [],
            deletedProductIds: [],
            deletedCustomerIds: [],
          };

      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data }),
      } as Response;
    });

    vi.stubGlobal("fetch", fetchMock);

    const result = await syncCatalogPull(auth);

    expect(requestedUrls).toHaveLength(11);
    expect(requestedUrls[10]).toContain("cursor=0");
    expect(result.mode).toBe("FULL_BOOTSTRAP");
    expect(result.cursor).toBe("9999");
    expect(result.hasMore).toBe(false);
    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: "9999" }),
    );
  });

  it("menguras lebih dari 50 transaksi pending dalam beberapa batch sekaligus di syncOutboxPush", async () => {
    const queue = new Map<string, OfflineSaleQueueItem>();
    for (let i = 1; i <= 75; i++) {
      const item = makePendingOutboxItem(i);
      queue.set(item.operationId, item);
    }

    vi.spyOn(offlineDb, "listOutbox").mockImplementation(async () =>
      Array.from(queue.values()),
    );
    vi.spyOn(offlineDb, "removeOutboxItem").mockImplementation(async (opId) => {
      queue.delete(opId);
    });
    vi.spyOn(offlineDb, "updateOutboxItem").mockImplementation(
      async (opId, patch) => {
        const cur = queue.get(opId);
        if (cur) queue.set(opId, { ...cur, ...patch });
      },
    );

    const batchSizes: number[] = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          operations: Array<{ operationId: string }>;
        };
        batchSizes.push(body.operations.length);
        const data: SyncPushResponseDTO = {
          serverTimeUtc: "2026-12-05T12:00:00.000Z",
          processedCount: body.operations.length,
          acceptedCount: body.operations.length,
          rejectedCount: 0,
          results: body.operations.map((op) => ({
            operationId: op.operationId,
            status: "ACK",
          })),
        };
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data }),
        } as Response;
      },
    );

    vi.stubGlobal("fetch", fetchMock);

    const summary = await syncOutboxPush("tenant-1:store-1:user-1");

    expect(batchSizes).toEqual([50, 25]);
    expect(summary).toEqual({
      attempted: 75,
      accepted: 75,
      rejected: 0,
      priceDriftAccepted: 0,
      remainingPending: 0,
    });
  });
});
