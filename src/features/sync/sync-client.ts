import type { VerifiedAuthContext } from "@/types/auth";
import type { CustomerDTO } from "@/types/customer";
import type { ProductCatalogItemDTO } from "@/types/inventory";
import type { SyncPullResponseDTO, SyncPushResponseDTO } from "@/types/sync";
import {
  buildScopeKey,
  mergeCatalogDelta,
  offlineDb,
  type OfflineCatalogCache,
} from "./offline-db";

export interface SyncPullClientResult {
  products: ProductCatalogItemDTO[];
  customers: CustomerDTO[];
  cursor: string;
  lastSyncedAt: string;
  mode: "FULL_BOOTSTRAP" | "DELTA";
  hasMore: boolean;
}

export async function syncCatalogPull(
  auth: VerifiedAuthContext,
  options?: { forceFull?: boolean },
): Promise<SyncPullClientResult> {
  const scopeKey = buildScopeKey(auth.tenant.id, auth.store.id, auth.user.id);
  const existingCache = await offlineDb.loadCatalogCache(scopeKey);

  let cursor =
    options?.forceFull || !existingCache ? "0" : existingCache.cursor;
  let products = existingCache?.products ?? [];
  let customers = existingCache?.customers ?? [];
  let lastMode: "FULL_BOOTSTRAP" | "DELTA" = "FULL_BOOTSTRAP";
  let lastSyncedAt = new Date().toISOString();
  let hasMore = false;

  // Loop maksimal 10 halaman jika ada banyak delta perubahan
  for (let page = 0; page < 10; page++) {
    const res = await fetch(
      `/api/sync/pull?cursor=${encodeURIComponent(cursor)}&limit=250`,
      { cache: "no-store" },
    );
    if (!res.ok) {
      throw new Error(`Sync pull gagal (${res.status}).`);
    }
    const json = (await res.json()) as {
      success: boolean;
      data: SyncPullResponseDTO;
    };
    if (!json.success || !json.data) {
      throw new Error("Respons sync pull tidak valid.");
    }

    const pull = json.data;
    const merged = mergeCatalogDelta({ products, customers }, pull);
    products = merged.products;
    customers = merged.customers;
    cursor = pull.latestCursor;
    lastMode = pull.mode;
    lastSyncedAt = pull.serverTimeUtc;
    hasMore = pull.hasMore;

    if (!pull.hasMore) {
      break;
    }
  }

  // Fallback ke satu kali FULL_BOOTSTRAP (cursor=0) jika setelah 10 halaman delta masih tertinggal
  if (hasMore) {
    const bootstrapRes = await fetch("/api/sync/pull?cursor=0&limit=250", {
      cache: "no-store",
    });
    if (!bootstrapRes.ok) {
      throw new Error(`Sync pull bootstrap gagal (${bootstrapRes.status}).`);
    }
    const bootstrapJson = (await bootstrapRes.json()) as {
      success: boolean;
      data: SyncPullResponseDTO;
    };
    if (!bootstrapJson.success || !bootstrapJson.data) {
      throw new Error("Respons sync pull bootstrap tidak valid.");
    }

    const bootstrapPull = bootstrapJson.data;
    const merged = mergeCatalogDelta({ products, customers }, bootstrapPull);
    products = merged.products;
    customers = merged.customers;
    cursor = bootstrapPull.latestCursor;
    lastMode = bootstrapPull.mode;
    lastSyncedAt = bootstrapPull.serverTimeUtc;
    hasMore = bootstrapPull.hasMore;
  }

  const nextCache: OfflineCatalogCache = {
    scopeKey,
    auth,
    products,
    customers,
    cursor,
    lastSyncedAt,
  };
  await offlineDb.saveCatalogCache(nextCache);

  return {
    products,
    customers,
    cursor,
    lastSyncedAt,
    mode: lastMode,
    hasMore,
  };
}

export interface SyncPushClientSummary {
  attempted: number;
  accepted: number;
  rejected: number;
  priceDriftAccepted: number;
  remainingPending: number;
}

export async function syncOutboxPush(
  scopeKey: string,
): Promise<SyncPushClientSummary> {
  let totalAttempted = 0;
  let totalAccepted = 0;
  let totalRejected = 0;
  let totalPriceDriftAccepted = 0;
  let remainingPending = 0;

  // Kuras antrean hingga 10 batch (maksimal 500 transaksi per sinkronisasi) selama ada kemajuan
  for (let batch = 0; batch < 10; batch++) {
    const allItems = await offlineDb.listOutbox(scopeKey);
    const pendingItems = allItems
      .filter((item) => item.status === "PENDING")
      // Kirim secara kronologis (paling lama dulu) agar urutan nomor struk rapi
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, 50);

    if (pendingItems.length === 0) {
      remainingPending = 0;
      break;
    }

    const res = await fetch("/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operations: pendingItems.map((item) => ({
          operationId: item.operationId,
          operationType: "SALE_CREATE" as const,
          clientCreatedAt: item.createdAt,
          clientExpectedGrandTotal: item.previewSale.grandTotal,
          clientItemPrices: item.previewSale.items
            .filter((si) => Boolean(si.productUnitId))
            .map((si) => ({
              productId: si.productId,
              productUnitId: si.productUnitId!,
              unitPrice: si.unitPriceSnapshot,
            })),
          resolvePriceDrift: item.resolvePriceDrift ?? "NONE",
          payload: item.payload,
        })),
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new Error(errJson?.message ?? `Sync push gagal (${res.status}).`);
    }

    const json = (await res.json()) as {
      success: boolean;
      data: SyncPushResponseDTO;
    };
    if (!json.success || !json.data) {
      throw new Error("Respons sync push tidak valid.");
    }

    let batchAccepted = 0;
    let batchRejected = 0;
    let batchPriceDriftAccepted = 0;

    for (const itemResult of json.data.results) {
      if (
        itemResult.status === "ACK" ||
        itemResult.status === "DUPLICATE" ||
        itemResult.status === "NEEDS_REVIEW"
      ) {
        await offlineDb.removeOutboxItem(itemResult.operationId);
        batchAccepted++;
        if (itemResult.priceDrift?.hasPriceDrift) {
          batchPriceDriftAccepted++;
        }
      } else {
        const original = pendingItems.find(
          (p) => p.operationId === itemResult.operationId,
        );
        await offlineDb.updateOutboxItem(itemResult.operationId, {
          status: "FAILED",
          attempts: (original?.attempts ?? 0) + 1,
          errorCode: itemResult.errorCode ?? null,
          priceDrift: itemResult.priceDrift ?? null,
          lastError:
            itemResult.errorMessage ?? "Transaksi ditolak oleh server.",
        });
        batchRejected++;
      }
    }

    totalAttempted += pendingItems.length;
    totalAccepted += batchAccepted;
    totalRejected += batchRejected;
    totalPriceDriftAccepted += batchPriceDriftAccepted;

    const afterItems = await offlineDb.listOutbox(scopeKey);
    remainingPending = afterItems.filter((i) => i.status === "PENDING").length;

    if (remainingPending === 0 || batchAccepted === 0) {
      break;
    }
  }

  return {
    attempted: totalAttempted,
    accepted: totalAccepted,
    rejected: totalRejected,
    priceDriftAccepted: totalPriceDriftAccepted,
    remainingPending,
  };
}
