import Decimal from "decimal.js";
import type { CreateSaleInput } from "@/features/pos/schemas";
import type { OfflinePriceDriftInfo } from "@/features/sync/price-drift";
import type { VerifiedAuthContext } from "@/types/auth";
import type { CustomerDTO } from "@/types/customer";
import type { ProductCatalogItemDTO } from "@/types/inventory";
import type { SaleDTO } from "@/types/pos";
import type { SyncPullResponseDTO } from "@/types/sync";

const DB_NAME = "grosir_pos_offline_v1";
const DB_VERSION = 1;
const STORE_CATALOG = "catalog_cache";
const STORE_OUTBOX = "outbox_queue";
const STORE_META = "app_meta";

export interface OfflineCatalogCache {
  scopeKey: string;
  auth: VerifiedAuthContext;
  products: ProductCatalogItemDTO[];
  customers: CustomerDTO[];
  cursor: string;
  lastSyncedAt: string;
}

export interface OfflineSaleQueueItem {
  operationId: string;
  scopeKey: string;
  localReceiptNumber: string;
  status: "PENDING" | "FAILED";
  attempts: number;
  lastError: string | null;
  errorCode?: string | null;
  priceDrift?: OfflinePriceDriftInfo | null;
  resolvePriceDrift?: "NONE" | "ADJUST_DISCOUNT";
  createdAt: string;
  createdAtJakarta: string;
  payload: CreateSaleInput;
  previewSale: SaleDTO;
}

export function buildScopeKey(
  tenantId: string,
  storeId: string,
  userId?: string,
): string {
  return userId
    ? `${tenantId}:${storeId}:${userId}`
    : `${tenantId}:${storeId}`;
}

/**
 * Pure helper: menggabungkan hasil SyncPullResponseDTO (FULL_BOOTSTRAP atau DELTA)
 * ke daftar produk dan pelanggan lokal secara deterministik.
 */
export function mergeCatalogDelta(
  current: {
    products: ProductCatalogItemDTO[];
    customers: CustomerDTO[];
  },
  pull: SyncPullResponseDTO,
): {
  products: ProductCatalogItemDTO[];
  customers: CustomerDTO[];
} {
  if (pull.mode === "FULL_BOOTSTRAP") {
    return {
      products: [...pull.products].sort((a, b) => a.name.localeCompare(b.name)),
      customers: [...pull.customers].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  const productMap = new Map(current.products.map((p) => [p.id, p]));
  for (const deletedId of pull.deletedProductIds) {
    productMap.delete(deletedId);
  }
  for (const upserted of pull.products) {
    productMap.set(upserted.id, upserted);
  }

  const customerMap = new Map(current.customers.map((c) => [c.id, c]));
  for (const deletedId of pull.deletedCustomerIds) {
    customerMap.delete(deletedId);
  }
  for (const upserted of pull.customers) {
    customerMap.set(upserted.id, upserted);
  }

  return {
    products: Array.from(productMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    customers: Array.from(customerMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  };
}

/**
 * Pure helper: mengurangi saldo stok lokal secara optimistik saat transaksi offline dicatat,
 * agar sisa stok di layar kasir langsung mencerminkan penjualan offline.
 */
export function applyOptimisticStockDeduction(
  products: ProductCatalogItemDTO[],
  deductions: Array<{ productId: string; qtyBase: string }>,
): ProductCatalogItemDTO[] {
  const deltaByProduct = new Map<string, Decimal>();
  for (const d of deductions) {
    const prev = deltaByProduct.get(d.productId) ?? new Decimal(0);
    deltaByProduct.set(d.productId, prev.plus(new Decimal(d.qtyBase)));
  }

  return products.map((product) => {
    const deduct = deltaByProduct.get(product.id);
    if (!deduct) return product;

    const currentQty = new Decimal(product.stockBalance?.qtyOnHand ?? "0");
    const nextQty = currentQty.minus(deduct).toDecimalPlaces(3);
    const hasShortage = nextQty.isNegative();

    return {
      ...product,
      stockBalance: product.stockBalance
        ? {
            ...product.stockBalance,
            qtyOnHand: nextQty.toFixed(3),
            hasShortage,
          }
        : {
            id: `local-${product.id}`,
            storeId: "",
            productId: product.id,
            qtyOnHand: nextQty.toFixed(3),
            reservedQty: "0.000",
            hasShortage,
            version: 0,
            updatedAt: new Date().toISOString(),
          },
    };
  });
}

function isIndexedDbSupported(): boolean {
  return (
    typeof window !== "undefined" && typeof window.indexedDB !== "undefined"
  );
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbSupported()) {
      reject(new Error("IndexedDB tidak tersedia di browser ini."));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CATALOG)) {
        db.createObjectStore(STORE_CATALOG, { keyPath: "scopeKey" });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        const outbox = db.createObjectStore(STORE_OUTBOX, {
          keyPath: "operationId",
        });
        outbox.createIndex("by_scope", "scopeKey", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Gagal membuka IndexedDB."));
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openOfflineDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let result: T;
        let settled = false;
        const finishReject = (err: unknown) => {
          if (settled) return;
          settled = true;
          db.close();
          reject(
            err instanceof Error
              ? err
              : new Error("Transaksi IndexedDB gagal."),
          );
        };

        let tx: IDBTransaction;
        try {
          tx = db.transaction(storeName, mode);
        } catch (err) {
          finishReject(err);
          return;
        }

        const store = tx.objectStore(storeName);
        let req: IDBRequest<T>;
        try {
          req = executor(store);
        } catch (err) {
          finishReject(err);
          return;
        }

        req.onsuccess = () => {
          result = req.result;
        };
        req.onerror = () => {
          finishReject(req.error ?? new Error("Transaksi IndexedDB gagal."));
        };
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          db.close();
          resolve(result);
        };
        tx.onerror = () => {
          finishReject(
            tx.error ?? req.error ?? new Error("Transaksi IndexedDB gagal."),
          );
        };
        tx.onabort = () => {
          finishReject(
            tx.error ?? new Error("Transaksi IndexedDB dibatalkan."),
          );
        };
      }),
  );
}

export const offlineDb = {
  async saveCatalogCache(cache: OfflineCatalogCache): Promise<void> {
    if (!isIndexedDbSupported()) return;
    await runTx(STORE_CATALOG, "readwrite", (store) => store.put(cache));
    await runTx(STORE_META, "readwrite", (store) =>
      store.put({ key: "lastActiveScopeKey", value: cache.scopeKey }),
    );
  },

  async loadCatalogCache(
    scopeKey: string,
  ): Promise<OfflineCatalogCache | null> {
    if (!isIndexedDbSupported()) return null;
    try {
      const result = await runTx<OfflineCatalogCache | undefined>(
        STORE_CATALOG,
        "readonly",
        (store) => store.get(scopeKey),
      );
      return result ?? null;
    } catch {
      return null;
    }
  },

  async loadLastActiveCatalogCache(): Promise<OfflineCatalogCache | null> {
    if (!isIndexedDbSupported()) return null;
    try {
      const meta = await runTx<{ key: string; value: string } | undefined>(
        STORE_META,
        "readonly",
        (store) => store.get("lastActiveScopeKey"),
      );
      if (!meta?.value) return null;
      return this.loadCatalogCache(meta.value);
    } catch {
      return null;
    }
  },

  async enqueueOfflineSale(item: OfflineSaleQueueItem): Promise<void> {
    if (!isIndexedDbSupported()) {
      throw new Error("Penyimpanan offline (IndexedDB) tidak didukung browser.");
    }
    await runTx(STORE_OUTBOX, "readwrite", (store) => store.put(item));
  },

  async listOutbox(scopeKey: string): Promise<OfflineSaleQueueItem[]> {
    if (!isIndexedDbSupported()) return [];
    try {
      const items = await runTx<OfflineSaleQueueItem[]>(
        STORE_OUTBOX,
        "readonly",
        (store) => store.index("by_scope").getAll(scopeKey),
      );
      return (items ?? []).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    } catch {
      return [];
    }
  },

  async updateOutboxItem(
    operationId: string,
    patch: Partial<
      Pick<
        OfflineSaleQueueItem,
        | "status"
        | "attempts"
        | "lastError"
        | "errorCode"
        | "priceDrift"
        | "resolvePriceDrift"
      >
    >,
  ): Promise<void> {
    if (!isIndexedDbSupported()) return;
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finishReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        db.close();
        reject(
          err instanceof Error
            ? err
            : new Error("Gagal memperbarui antrean offline di IndexedDB."),
        );
      };

      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE_OUTBOX, "readwrite");
      } catch (err) {
        finishReject(err);
        return;
      }

      const store = tx.objectStore(STORE_OUTBOX);
      const getReq = store.get(operationId);

      getReq.onsuccess = () => {
        const existing = getReq.result as OfflineSaleQueueItem | undefined;
        if (!existing) return;
        const putReq = store.put({ ...existing, ...patch });
        putReq.onerror = () => {
          finishReject(
            putReq.error ??
              new Error("Gagal menyimpan pembaruan antrean offline."),
          );
        };
      };
      getReq.onerror = () => {
        finishReject(
          getReq.error ?? new Error("Gagal membaca antrean offline."),
        );
      };

      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        db.close();
        resolve();
      };
      tx.onerror = () => {
        finishReject(
          tx.error ?? new Error("Transaksi pembaruan antrean offline gagal."),
        );
      };
      tx.onabort = () => {
        finishReject(
          tx.error ??
            new Error("Transaksi pembaruan antrean offline dibatalkan."),
        );
      };
    });
  },

  async removeOutboxItem(operationId: string): Promise<void> {
    if (!isIndexedDbSupported()) return;
    await runTx(STORE_OUTBOX, "readwrite", (store) =>
      store.delete(operationId),
    );
  },

  async clearLocalAuthCaches(): Promise<void> {
    if (!isIndexedDbSupported()) return;
    try {
      await runTx(STORE_META, "readwrite", (store) =>
        store.delete("lastActiveScopeKey"),
      );
    } catch {
      // Abaikan jika store meta belum ada
    }
    try {
      await runTx(STORE_CATALOG, "readwrite", (store) => store.clear());
    } catch {
      // Abaikan jika store catalog belum ada
    }
  },
};
