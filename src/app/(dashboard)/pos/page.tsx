"use client";

import Decimal from "decimal.js";
import {
  AlertTriangle,
  Banknote,
  Barcode,
  CheckCircle2,
  CloudOff,
  CreditCard,
  History,
  Minus,
  MonitorSmartphone,
  Package,
  PauseCircle,
  Plus,
  QrCode,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { HeldCartsModal } from "@/components/pos/HeldCartsModal";
import { OfflineOutboxModal } from "@/components/pos/OfflineOutboxModal";
import { ReceiptModal } from "@/components/pos/ReceiptModal";
import { SalesHistoryModal } from "@/components/pos/SalesHistoryModal";
import { ShiftDrawerModal } from "@/components/pos/ShiftDrawerModal";
import { SupervisorPinModal } from "@/components/pos/SupervisorPinModal";
import {
  calculateCartLine,
  calculateCartTotals,
} from "@/features/pos/calculations";
import {
  calculateExclusiveTax,
  checkCashierDiscountNeedsApproval,
} from "@/features/pos/supervisor-policy";
import {
  clearAllHeldCarts,
  loadHeldCarts,
  saveHeldCarts,
  type HeldCartRecord,
} from "@/features/pos/held-carts";
import {
  applyOptimisticStockDeduction,
  buildScopeKey,
  offlineDb,
  type OfflineSaleQueueItem,
} from "@/features/sync/offline-db";
import { syncCatalogPull, syncOutboxPush } from "@/features/sync/sync-client";
import { formatJakartaDateTime } from "@/lib/date";
import type { VerifiedAuthContext } from "@/types/auth";
import type { CustomerDTO } from "@/types/customer";
import type { PaymentMethod } from "@/types/enums";
import type { ProductCatalogItemDTO, ProductUnitDTO } from "@/types/inventory";
import type { SaleDTO, TodaySalesSummaryDTO } from "@/types/pos";
import type { CashierShiftDTO } from "@/types/shift";

interface CartItem {
  lineKey: string;
  productId: string;
  productUnitId: string;
  qty: string;
  discountAmount: string;
}

interface PaymentEntry {
  id: string;
  method: PaymentMethod;
  amount: string;
  referenceNo: string;
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatRupiah(value: string | number | Decimal): string {
  const num = Number(value.toString());
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(num);
}

function formatExactAmountInput(val: Decimal): string {
  const fixed = val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
  return fixed.endsWith(".00") ? fixed.slice(0, -3) : fixed;
}

function formatStock(value: string): string {
  const num = Number(value);
  if (Number.isNaN(num)) return value;
  return Number.isInteger(num)
    ? String(num)
    : num.toFixed(3).replace(/\.?0+$/, "");
}

function getDefaultUnit(product: ProductCatalogItemDTO): ProductUnitDTO | null {
  return (
    product.units.find((u) => u.isDefaultSaleUnit) ??
    product.units.find((u) => u.isBaseUnit) ??
    product.units[0] ??
    null
  );
}

function applyPendingOutboxStockDeductions(
  catalogProducts: ProductCatalogItemDTO[],
  outbox: OfflineSaleQueueItem[],
): ProductCatalogItemDTO[] {
  const pendingDeductions = outbox
    .filter((item) => item.status === "PENDING")
    .flatMap((item) =>
      item.previewSale.items.map((si) => ({
        productId: si.productId,
        qtyBase: si.qtyBase,
      })),
    );
  if (pendingDeductions.length === 0) {
    return catalogProducts;
  }
  return applyOptimisticStockDeduction(catalogProducts, pendingDeductions);
}

const QUICK_CASH_NOMINALS = [10000, 20000, 50000, 100000];

export default function PosPage() {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [products, setProducts] = useState<ProductCatalogItemDTO[]>([]);
  const [customers, setCustomers] = useState<CustomerDTO[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [todaySummary, setTodaySummary] = useState<TodaySalesSummaryDTO | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modal Tambah Cepat Pelanggan di Layar Kasir
  const [showQuickCustomerModal, setShowQuickCustomerModal] = useState(false);
  const [quickCustName, setQuickCustName] = useState("");
  const [quickCustPhone, setQuickCustPhone] = useState("");
  const [quickCustAddress, setQuickCustAddress] = useState("");
  const [savingQuickCust, setSavingQuickCust] = useState(false);
  const [quickCustError, setQuickCustError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderDiscount, setOrderDiscount] = useState("0");
  const [notes, setNotes] = useState("");
  const [operationId, setOperationId] = useState<string>(() => generateUuid());

  // State pembayaran (mendukung tunggal & split payment)
  const [payments, setPayments] = useState<PaymentEntry[]>([
    { id: "pay-1", method: "CASH", amount: "", referenceNo: "" },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal Struk, Riwayat, Shift, Keranjang Diparkir & Antrean Offline
  const [mobilePosTab, setMobilePosTab] = useState<"catalog" | "cart">(
    "catalog",
  );
  const [activeReceipt, setActiveReceipt] = useState<SaleDTO | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showOutboxModal, setShowOutboxModal] = useState(false);
  const [activeShift, setActiveShift] = useState<CashierShiftDTO | null>(null);
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [heldCarts, setHeldCarts] = useState<HeldCartRecord[]>([]);
  const [showHeldCartsModal, setShowHeldCartsModal] = useState(false);
  const [showDiscountPinModal, setShowDiscountPinModal] = useState(false);
  const [showParkInput, setShowParkInput] = useState(false);
  const [parkLabel, setParkLabel] = useState("");

  // State Offline-First & Sinkronisasi
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [outboxItems, setOutboxItems] = useState<OfflineSaleQueueItem[]>([]);
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const syncQueuedSilentRef = useRef(true);

  const hasOpenModal = Boolean(
    activeReceipt ||
      showHistoryModal ||
      showShiftModal ||
      showHeldCartsModal ||
      showOutboxModal ||
      showQuickCustomerModal ||
      showDiscountPinModal,
  );
  const hasOpenModalRef = useRef(hasOpenModal);
  hasOpenModalRef.current = hasOpenModal;

  const focusBarcodeInput = useCallback((force = false) => {
    if (typeof window === "undefined") return;
    window.requestAnimationFrame(() => {
      if (hasOpenModalRef.current) return;
      if (!force && !window.matchMedia("(min-width: 1024px)").matches) return;
      const el = document.activeElement as HTMLElement | null;
      if (
        !force &&
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT") &&
        el !== searchInputRef.current
      ) {
        return;
      }
      searchInputRef.current?.focus();
    });
  }, []);

  const refreshOutbox = useCallback(async (scopeKey: string) => {
    const items = await offlineDb.listOutbox(scopeKey);
    setOutboxItems(items);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        try {
          await offlineDb.clearLocalAuthCaches();
          clearAllHeldCarts();
        } catch {
          // Abaikan kegagalan storage
        }
        router.push("/login");
        return;
      }
      if (!meRes.ok) {
        setLoadError(
          `Server sedang mengalami gangguan (HTTP ${meRes.status}). Silakan muat ulang halaman beberapa saat lagi.`,
        );
        return;
      }

      const meJson = await meRes.json();
      const verifiedAuth = meJson.data as VerifiedAuthContext;
      setAuth(verifiedAuth);
      setIsOnline(true);

      const scopeKey = buildScopeKey(
        verifiedAuth.tenant.id,
        verifiedAuth.store.id,
        verifiedAuth.user.id,
      );

      const [pullResult, salesRes, shiftsRes, queued] = await Promise.all([
        syncCatalogPull(verifiedAuth),
        fetch("/api/sales?limit=1").catch(() => null),
        fetch("/api/shifts?limit=1").catch(() => null),
        offlineDb.listOutbox(scopeKey),
      ]);

      const salesJson =
        salesRes && salesRes.ok ? await salesRes.json().catch(() => null) : null;
      const shiftsJson =
        shiftsRes && shiftsRes.ok
          ? await shiftsRes.json().catch(() => null)
          : null;

      const syncedProducts = applyPendingOutboxStockDeductions(
        pullResult.products,
        queued,
      );

      setProducts(syncedProducts);
      setCustomers(pullResult.customers);
      setLastSyncedAt(pullResult.lastSyncedAt);
      setTodaySummary(salesJson?.data?.summary ?? null);
      setActiveShift(shiftsJson?.data?.activeShift ?? null);
      setOutboxItems(queued);
      setHeldCarts(loadHeldCarts(scopeKey));
    } catch {
      // Fallback mulus ke cache IndexedDB lokal saat internet/server terputus
      setIsOnline(false);
      const cached = await offlineDb.loadLastActiveCatalogCache();
      if (cached) {
        setAuth(cached.auth);
        setProducts(cached.products);
        setCustomers(cached.customers);
        setLastSyncedAt(cached.lastSyncedAt);
        const queued = await offlineDb.listOutbox(cached.scopeKey);
        setOutboxItems(queued);
        setHeldCarts(loadHeldCarts(cached.scopeKey));
        setFeedback({
          type: "error",
          text: "Mode Offline aktif: menggunakan katalog & pelanggan tersimpan lokal.",
        });
      } else {
        setLoadError(
          "Gagal terhubung ke server dan belum ada data katalog tersimpan lokal di perangkat ini. Periksa koneksi lalu coba muat ulang.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  const handleSyncNow = useCallback(
    async (silent = false) => {
      if (!auth) return;
      if (syncInFlightRef.current) {
        syncQueuedRef.current = true;
        if (!silent) {
          syncQueuedSilentRef.current = false;
        }
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOnline(false);
        if (!silent) {
          setFeedback({
            type: "error",
            text: "Perangkat masih offline. Sinkronisasi akan berjalan otomatis saat koneksi kembali.",
          });
        }
        return;
      }

      const scopeKey = buildScopeKey(
        auth.tenant.id,
        auth.store.id,
        auth.user.id,
      );
      syncInFlightRef.current = true;
      setSyncing(true);
      let currentSilent = silent;

      try {
        while (true) {
          syncQueuedRef.current = false;
          syncQueuedSilentRef.current = true;

          const pushSummary = await syncOutboxPush(scopeKey);
          const pullResult = await syncCatalogPull(auth);
          const [salesRes, shiftsRes, remainingOutbox] = await Promise.all([
            fetch("/api/sales?limit=1").catch(() => null),
            fetch("/api/shifts?limit=1").catch(() => null),
            offlineDb.listOutbox(scopeKey),
          ]);
          const salesJson =
            salesRes && salesRes.ok
              ? await salesRes.json().catch(() => null)
              : null;
          const shiftsJson =
            shiftsRes && shiftsRes.ok
              ? await shiftsRes.json().catch(() => null)
              : null;

          const syncedProducts = applyPendingOutboxStockDeductions(
            pullResult.products,
            remainingOutbox,
          );

          setIsOnline(true);
          setProducts(syncedProducts);
          setCustomers(pullResult.customers);
          setLastSyncedAt(pullResult.lastSyncedAt);
          setOutboxItems(remainingOutbox);
          if (salesJson?.data?.summary) {
            setTodaySummary(salesJson.data.summary);
          }
          if (shiftsJson?.success) {
            setActiveShift(shiftsJson.data?.activeShift ?? null);
          }

          if (pushSummary.attempted > 0) {
            setFeedback({
              type: pushSummary.rejected > 0 ? "error" : "success",
              text:
                pushSummary.rejected > 0
                  ? `Sinkronisasi selesai: ${pushSummary.accepted} terkirim, ${pushSummary.rejected} perlu ditinjau (cek Antrean Offline).`
                  : pushSummary.priceDriftAccepted > 0
                    ? `${pushSummary.accepted} transaksi offline tersinkron (${pushSummary.priceDriftAccepted} memiliki catatan selisih harga di Audit Log).`
                    : `${pushSummary.accepted} transaksi offline berhasil disinkronkan ke server.`,
            });
          } else if (!currentSilent) {
            setFeedback({
              type: "success",
              text: "Katalog produk, stok, dan pelanggan sudah tersinkron dengan server.",
            });
          }

          if (!syncQueuedRef.current) {
            break;
          }
          currentSilent = syncQueuedSilentRef.current;
        }
      } catch (err) {
        syncQueuedRef.current = false;
        syncQueuedSilentRef.current = true;
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          setIsOnline(false);
        }
        if (!currentSilent) {
          setFeedback({
            type: "error",
            text:
              err instanceof Error
                ? err.message
                : "Sinkronisasi gagal. Periksa koneksi internet.",
          });
        }
      } finally {
        syncInFlightRef.current = false;
        setSyncing(false);
      }
    },
    [auth],
  );

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsOnline(navigator.onLine);
    }
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Pantau status koneksi browser & auto-sync saat online kembali
  useEffect(() => {
    function onOnline() {
      setIsOnline(true);
      handleSyncNow(true);
    }
    function onOffline() {
      setIsOnline(false);
    }
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [handleSyncNow]);

  // Background auto-sync tiap 60 detik bila ada antrean PENDING dan sedang online
  useEffect(() => {
    const hasPending = outboxItems.some((i) => i.status === "PENDING");
    if (!isOnline || !hasPending) return;
    const timer = window.setInterval(() => {
      handleSyncNow(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isOnline, outboxItems, handleSyncNow]);

  // Shortcut Keyboard: F2 fokus ke input scan/cari (abaikan jika ada modal terbuka)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "F2") {
        if (hasOpenModalRef.current) return;
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ["ALL", ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== "ALL" && p.category !== selectedCategory) {
        return false;
      }
      if (!kw) return true;
      if (
        p.name.toLowerCase().includes(kw) ||
        p.sku.toLowerCase().includes(kw) ||
        (p.barcode && p.barcode.toLowerCase().includes(kw))
      ) {
        return true;
      }
      return p.units.some((u) => u.barcode && u.barcode.toLowerCase().includes(kw));
    });
  }, [products, search, selectedCategory]);

  // Tambahkan barang ke keranjang (menggabungkan baris jika produk & satuan sama)
  const addToCart = useCallback(
    (product: ProductCatalogItemDTO, specificUnit?: ProductUnitDTO) => {
      const unit = specificUnit ?? getDefaultUnit(product);
      if (!unit) {
        setFeedback({
          type: "error",
          text: `Produk "${product.name}" belum memiliki satuan aktif.`,
        });
        return;
      }

      setCart((prev) => {
        const existingIdx = prev.findIndex(
          (item) =>
            item.productId === product.id && item.productUnitId === unit.id,
        );

        if (existingIdx >= 0) {
          const updated = [...prev];
          const nextQty = new Decimal(updated[existingIdx].qty || "0")
            .plus(1)
            .toDecimalPlaces(3);
          updated[existingIdx] = {
            ...updated[existingIdx],
            qty: nextQty.isInteger()
              ? nextQty.toFixed(0)
              : nextQty.toFixed(3).replace(/\.?0+$/, ""),
          };
          return updated;
        }

        return [
          ...prev,
          {
            lineKey: `${product.id}:${unit.id}:${Date.now()}`,
            productId: product.id,
            productUnitId: unit.id,
            qty: "1",
            discountAmount: "0",
          },
        ];
      });

      setFeedback({
        type: "success",
        text: `Ditambahkan: ${product.name} (${unit.unitName})`,
      });
      focusBarcodeInput();
    },
    [focusBarcodeInput],
  );

  // Dukungan Barcode Scanner (Enter langsung cocokkan barcode satuan -> barcode produk -> SKU)
  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = search.trim();
    if (!raw) return;
    const lowered = raw.toLowerCase();

    // 1. Cek kecocokan persis barcode pada ProductUnit (misal scan barcode Dus langsung tambah satuan Dus!)
    for (const product of products) {
      const matchedUnit = product.units.find(
        (u) => u.barcode && u.barcode.toLowerCase() === lowered,
      );
      if (matchedUnit) {
        addToCart(product, matchedUnit);
        setSearch("");
        focusBarcodeInput(true);
        return;
      }
    }

    // 2. Cek kecocokan persis barcode produk atau SKU
    const exactProduct = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === lowered) ||
        p.sku.toLowerCase() === lowered,
    );
    if (exactProduct) {
      addToCart(exactProduct);
      setSearch("");
      focusBarcodeInput(true);
      return;
    }

    // 3. Jika hanya ada 1 hasil pencarian, tambahkan langsung
    if (filteredProducts.length === 1) {
      addToCart(filteredProducts[0]);
      setSearch("");
      focusBarcodeInput(true);
      return;
    }

    // 4. Jika tidak ada kecocokan, beri umpan balik jelas & kosongkan/fokus ulang input agar scan berikutnya tidak menumpuk
    if (filteredProducts.length === 0) {
      setFeedback({
        type: "error",
        text: `Produk/barcode "${raw}" tidak ditemukan.`,
      });
      setSearch("");
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
  }

  function updateCartItem(
    lineKey: string,
    patch: Partial<Pick<CartItem, "productUnitId" | "qty" | "discountAmount">>,
  ) {
    setCart((prev) => {
      const target = prev.find((item) => item.lineKey === lineKey);
      if (!target) return prev;

      if (patch.qty !== undefined && patch.qty !== "") {
        const product = productMap.get(target.productId);
        if (product && !product.isWeighable && !/^\d+$/.test(patch.qty)) {
          return prev;
        }
      }

      const updated: CartItem = { ...target, ...patch };

      // Jika satuan diubah dan sudah ada baris lain dengan produk + satuan yang sama, gabungkan otomatis
      if (patch.productUnitId && patch.productUnitId !== target.productUnitId) {
        const duplicateIdx = prev.findIndex(
          (item) =>
            item.lineKey !== lineKey &&
            item.productId === updated.productId &&
            item.productUnitId === updated.productUnitId,
        );

        if (duplicateIdx >= 0) {
          const existing = prev[duplicateIdx];
          const existingQty =
            existing.qty !== "" && !Number.isNaN(Number(existing.qty))
              ? new Decimal(existing.qty)
              : new Decimal(0);
          const incomingQty =
            updated.qty !== "" && !Number.isNaN(Number(updated.qty))
              ? new Decimal(updated.qty)
              : new Decimal(0);
          const mergedQty = existingQty.plus(incomingQty).toDecimalPlaces(3);

          const existingDisc =
            existing.discountAmount !== "" &&
            !Number.isNaN(Number(existing.discountAmount))
              ? new Decimal(existing.discountAmount)
              : new Decimal(0);
          const incomingDisc =
            updated.discountAmount !== "" &&
            !Number.isNaN(Number(updated.discountAmount))
              ? new Decimal(updated.discountAmount)
              : new Decimal(0);
          const mergedDisc = existingDisc.plus(incomingDisc).toDecimalPlaces(2);

          return prev
            .filter((item) => item.lineKey !== lineKey)
            .map((item) =>
              item.lineKey === existing.lineKey
                ? {
                    ...item,
                    qty: mergedQty.isInteger()
                      ? mergedQty.toFixed(0)
                      : mergedQty.toFixed(3).replace(/\.?0+$/, ""),
                    discountAmount: mergedDisc.toFixed(2),
                  }
                : item,
            );
        }
      }

      return prev.map((item) => (item.lineKey === lineKey ? updated : item));
    });
  }

  function stepCartQty(lineKey: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.lineKey !== lineKey) return item;
          const safeCurrent =
            item.qty !== "" && !Number.isNaN(Number(item.qty))
              ? item.qty
              : "0";
          const current = new Decimal(safeCurrent);
          const next = current.plus(delta).toDecimalPlaces(3);
          if (next.lte(0)) return null;
          return {
            ...item,
            qty: next.isInteger()
              ? next.toFixed(0)
              : next.toFixed(3).replace(/\.?0+$/, ""),
          };
        })
        .filter((x): x is CartItem => x !== null),
    );
  }

  function removeCartItem(lineKey: string) {
    setCart((prev) => prev.filter((item) => item.lineKey !== lineKey));
  }

  // Regenerate operationId setiap kali isi transaksi berubah agar edit setelah error/timeout tidak memakai struk lama,
  // sementara double-click pada transaksi identik tetap idempoten.
  useEffect(() => {
    setOperationId(generateUuid());
  }, [cart, selectedCustomerId, orderDiscount, notes, payments]);

  function resetCart() {
    setCart([]);
    setSelectedCustomerId("");
    setOrderDiscount("0");
    setNotes("");
    setPayments([{ id: "pay-1", method: "CASH", amount: "", referenceNo: "" }]);
    setOperationId(generateUuid());
    setShowParkInput(false);
    setParkLabel("");
    focusBarcodeInput();
  }

  function parkCurrentCart(customLabel?: string) {
    if (!auth || enrichedCart.length === 0) return;
    const scopeKey = buildScopeKey(
      auth.tenant.id,
      auth.store.id,
      auth.user.id,
    );
    const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);
    const now = new Date();
    const label =
      customLabel?.trim() ||
      selectedCustomer?.name ||
      `Antrean #${heldCarts.length + 1}`;

    const record: HeldCartRecord = {
      id: generateUuid(),
      label,
      customerId: selectedCustomerId,
      customerName: selectedCustomer?.name ?? null,
      items: cart,
      orderDiscount,
      notes,
      itemCount: enrichedCart.length,
      estimatedTotal: totals.grandTotal.toFixed(2),
      heldAt: now.toISOString(),
      heldAtJakarta: formatJakartaDateTime(now),
    };

    const next = [record, ...heldCarts];
    setHeldCarts(next);
    saveHeldCarts(scopeKey, next);
    resetCart();
    setFeedback({
      type: "success",
      text: `Keranjang "${label}" berhasil diparkir.`,
    });
  }

  function resumeHeldCart(record: HeldCartRecord) {
    if (!auth) return;
    const scopeKey = buildScopeKey(
      auth.tenant.id,
      auth.store.id,
      auth.user.id,
    );
    let next = heldCarts.filter((h) => h.id !== record.id);

    // Jika keranjang aktif sedang terisi, parkir otomatis terlebih dahulu agar tidak hilang
    if (enrichedCart.length > 0) {
      const activeCustomer = customers.find((c) => c.id === selectedCustomerId);
      const now = new Date();
      const autoRecord: HeldCartRecord = {
        id: generateUuid(),
        label: activeCustomer?.name ?? "Keranjang Sebelumnya",
        customerId: selectedCustomerId,
        customerName: activeCustomer?.name ?? null,
        items: cart,
        orderDiscount,
        notes,
        itemCount: enrichedCart.length,
        estimatedTotal: totals.grandTotal.toFixed(2),
        heldAt: now.toISOString(),
        heldAtJakarta: formatJakartaDateTime(now),
      };
      next = [autoRecord, ...next];
    }

    const validItems = record.items.filter((item) => {
      const product = productMap.get(item.productId);
      if (!product) return false;
      return product.units.some((u) => u.id === item.productUnitId);
    });
    const skippedItemsCount = record.items.length - validItems.length;

    const hasCustomerId = Boolean(record.customerId);
    const validCustomerId =
      hasCustomerId && customers.some((c) => c.id === record.customerId)
        ? record.customerId
        : "";
    const skippedCustomer = hasCustomerId && !validCustomerId;

    setHeldCarts(next);
    saveHeldCarts(scopeKey, next);
    setCart(validItems);
    setSelectedCustomerId(validCustomerId);
    setOrderDiscount(record.orderDiscount);
    setNotes(record.notes);
    setPayments([{ id: "pay-1", method: "CASH", amount: "", referenceNo: "" }]);
    setShowHeldCartsModal(false);

    if (skippedItemsCount > 0 || skippedCustomer) {
      const skippedParts: string[] = [];
      if (skippedItemsCount > 0) {
        skippedParts.push(
          `${skippedItemsCount} item nonaktif atau satuan tidak tersedia dilewati`,
        );
      }
      if (skippedCustomer) {
        skippedParts.push("pelanggan nonaktif dilepas");
      }
      setFeedback({
        type: "error",
        text:
          validItems.length === 0
            ? `Keranjang "${record.label}" tidak memiliki item aktif yang tersisa (${skippedParts.join(", ")}).`
            : `Keranjang "${record.label}" dilanjutkan dengan penyesuaian (${skippedParts.join(", ")}).`,
      });
    } else {
      setFeedback({
        type: "success",
        text: `Keranjang "${record.label}" dilanjutkan.`,
      });
    }
  }

  function deleteHeldCart(id: string) {
    if (!auth) return;
    const scopeKey = buildScopeKey(
      auth.tenant.id,
      auth.store.id,
      auth.user.id,
    );
    const next = heldCarts.filter((h) => h.id !== id);
    setHeldCarts(next);
    saveHeldCarts(scopeKey, next);
  }

  async function handleQuickCreateCustomer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setQuickCustError(null);
    setSavingQuickCust(true);
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: quickCustName.trim(),
          phoneWhatsapp: quickCustPhone.trim() || null,
          address: quickCustAddress.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setQuickCustError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal menambahkan pelanggan.",
        );
        return;
      }

      const created = json.data as CustomerDTO;
      setCustomers((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setSelectedCustomerId(created.id);
      setQuickCustName("");
      setQuickCustPhone("");
      setQuickCustAddress("");
      setShowQuickCustomerModal(false);
      setFeedback({
        type: "success",
        text: `Pelanggan "${created.name}" (${created.code}) ditambahkan dan dipilih.`,
      });
    } catch {
      setQuickCustError("Gagal terhubung ke server.");
    } finally {
      setSavingQuickCust(false);
    }
  }

  // Kalkulasi live setiap baris keranjang (termasuk harga grosir bertingkat & sisa stok)
  const enrichedCart = useMemo(() => {
    const productDemandBase = new Map<string, Decimal>();

    const rows = cart
      .map((item) => {
        const product = productMap.get(item.productId);
        if (!product) return null;
        const unit =
          product.units.find((u) => u.id === item.productUnitId) ??
          getDefaultUnit(product);
        if (!unit) return null;

        const safeQty =
          item.qty !== "" && !Number.isNaN(Number(item.qty)) && Number(item.qty) > 0
            ? item.qty
            : "0";
        const safeDisc =
          item.discountAmount !== "" &&
          !Number.isNaN(Number(item.discountAmount)) &&
          Number(item.discountAmount) >= 0
            ? item.discountAmount
            : "0";

        const calc = calculateCartLine({
          product,
          unit,
          qty: safeQty,
          discountAmount: safeDisc,
          storeId: auth?.store.id,
        });

        const prevDemand = productDemandBase.get(product.id) ?? new Decimal(0);
        productDemandBase.set(product.id, prevDemand.plus(calc.qtyBase));

        return {
          item,
          product,
          unit,
          calc,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    return rows.map((row) => {
      const stockOnHand = new Decimal(
        row.product.stockBalance?.qtyOnHand ?? "0",
      );
      const reservedQty = new Decimal(
        row.product.stockBalance?.reservedQty ?? "0",
      );
      const freeStock = stockOnHand.minus(reservedQty).toDecimalPlaces(3);
      const totalRequestedBase =
        productDemandBase.get(row.product.id) ?? row.calc.qtyBase;
      const exceedsStock = totalRequestedBase.gt(freeStock);

      return {
        ...row,
        stockOnHand,
        reservedQty,
        freeStock,
        totalRequestedBase,
        exceedsStock,
      };
    });
  }, [cart, productMap, auth?.store.id]);

  const totals = useMemo(() => {
    const safeOrderDisc =
      orderDiscount !== "" &&
      !Number.isNaN(Number(orderDiscount)) &&
      Number(orderDiscount) >= 0
        ? orderDiscount
        : "0";

    const rawSubtotal = enrichedCart
      .reduce((acc, r) => acc.plus(r.calc.lineTotal), new Decimal(0))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const itemDiscountTotal = enrichedCart
      .reduce((acc, r) => acc.plus(r.calc.discountAmount), new Decimal(0))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const grossSubtotalBeforeItemDiscount = enrichedCart
      .reduce((acc, r) => acc.plus(r.calc.grossLineTotal), new Decimal(0))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const exclusiveTax = calculateExclusiveTax({
      subtotal: rawSubtotal,
      orderDiscount: safeOrderDisc,
      taxEnabled: Boolean(auth?.tenant.taxEnabled),
      taxRatePct: auth?.tenant.taxRatePct ?? "0",
    });

    const computed = calculateCartTotals({
      lineTotals: enrichedCart.map((r) => r.calc.lineTotal),
      discountTotal: safeOrderDisc,
      taxTotal: exclusiveTax.toFixed(2),
    });

    const totalTierSavings = enrichedCart.reduce(
      (acc, r) => acc.plus(r.calc.savingsFromTier),
      new Decimal(0),
    );

    const hasStrictStockViolation =
      auth?.tenant.stockPolicy === "STRICT_STOCK" &&
      enrichedCart.some((r) => r.exceedsStock);

    const discountApproval = auth
      ? checkCashierDiscountNeedsApproval({
          role: auth.role,
          grossSubtotal: grossSubtotalBeforeItemDiscount,
          itemDiscountTotal,
          orderDiscount: computed.discountTotal,
          cashierMaxDiscountPct: auth.tenant.cashierMaxDiscountPct ?? "0",
        })
      : null;

    return {
      ...computed,
      itemDiscountTotal,
      totalTierSavings,
      hasStrictStockViolation,
      discountApproval,
    };
  }, [
    enrichedCart,
    orderDiscount,
    auth,
  ]);

  // Kalkulasi total pembayaran & kembalian
  const paymentSummary = useMemo(() => {
    let paidTotal = new Decimal(0);
    let nonCashPaid = new Decimal(0);
    for (const p of payments) {
      const val =
        p.amount !== "" && !Number.isNaN(Number(p.amount)) && Number(p.amount) > 0
          ? new Decimal(p.amount)
          : new Decimal(0);
      paidTotal = paidTotal.plus(val);
      if (p.method !== "CASH") {
        nonCashPaid = nonCashPaid.plus(val);
      }
    }

    const hasNonCashOverpayment = nonCashPaid.gt(totals.grandTotal);
    const diff = paidTotal.minus(totals.grandTotal).toDecimalPlaces(2);
    const isSufficient =
      enrichedCart.length > 0 &&
      totals.grandTotal.gte(0) &&
      paidTotal.gte(totals.grandTotal) &&
      !hasNonCashOverpayment &&
      payments.every((p) => Number(p.amount) > 0);

    return {
      totalPaid: paidTotal,
      change: diff.gt(0) ? diff : new Decimal(0),
      shortfall: diff.isNegative() ? diff.abs() : new Decimal(0),
      hasNonCashOverpayment,
      isSufficient,
    };
  }, [payments, totals.grandTotal, enrichedCart.length]);

  function setPrimaryPaymentMethod(method: PaymentMethod) {
    setPayments((prev) => {
      const first = prev[0] ?? {
        id: "pay-1",
        method: "CASH",
        amount: "",
        referenceNo: "",
      };
      const autoAmount =
        method !== "CASH" && totals.grandTotal.gt(0)
          ? formatExactAmountInput(totals.grandTotal)
          : first.amount;
      return [{ ...first, method, amount: autoAmount }, ...prev.slice(1)];
    });
  }

  function setExactPayment() {
    if (totals.grandTotal.lte(0)) return;
    setPayments((prev) => {
      const others = prev.slice(1).reduce((acc, p) => {
        const val = Number(p.amount);
        return acc.plus(!Number.isNaN(val) && val > 0 ? val : 0);
      }, new Decimal(0));
      const remaining = Decimal.max(
        new Decimal(0),
        totals.grandTotal.minus(others),
      );
      const first = prev[0] ?? {
        id: "pay-1",
        method: "CASH" as const,
        amount: "",
        referenceNo: "",
      };
      return [
        { ...first, amount: formatExactAmountInput(remaining) },
        ...prev.slice(1),
      ];
    });
  }

  function addSplitPayment() {
    const remaining = paymentSummary.shortfall.gt(0)
      ? formatExactAmountInput(paymentSummary.shortfall)
      : "";
    setPayments((prev) => [
      ...prev,
      {
        id: `pay-${Date.now()}`,
        method: "QRIS",
        amount: remaining,
        referenceNo: "",
      },
    ]);
  }

  function updatePaymentEntry(
    id: string,
    patch: Partial<Omit<PaymentEntry, "id">>,
  ) {
    setPayments((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
  }

  function removePaymentEntry(id: string) {
    setPayments((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  }

  const canCheckoutRole =
    auth?.role === "OWNER" || auth?.role === "ADMIN" || auth?.role === "CASHIER";
  const canVoidRole = auth?.role === "OWNER" || auth?.role === "ADMIN";

  async function handleCheckout(supervisorApprovalToken?: string) {
    setFeedback(null);

    if (!auth?.device) {
      setFeedback({
        type: "error",
        text: "Terminal kasir belum terikat. Silakan ikat perangkat di menu Perangkat terlebih dahulu.",
      });
      return;
    }

    if (!canCheckoutRole) {
      setFeedback({
        type: "error",
        text: `Peran ${auth.role} tidak diizinkan membuat transaksi kasir.`,
      });
      return;
    }

    if (enrichedCart.length === 0) {
      setFeedback({ type: "error", text: "Keranjang belanja masih kosong." });
      return;
    }

    if (enrichedCart.some((r) => r.calc.qty.lte(0))) {
      setFeedback({
        type: "error",
        text: "Pastikan seluruh kuantitas barang lebih besar dari 0.",
      });
      return;
    }

    if (
      enrichedCart.some(
        (r) => !r.product.isWeighable && !r.calc.qty.isInteger(),
      )
    ) {
      setFeedback({
        type: "error",
        text: "Kuantitas produk non-timbangan harus berupa bilangan bulat.",
      });
      return;
    }

    if (totals.hasStrictStockViolation) {
      setFeedback({
        type: "error",
        text: "Transaksi ditolak: kebijakan toko STRICT_STOCK tidak mengizinkan stok minus.",
      });
      return;
    }

    if (!paymentSummary.isSufficient) {
      setFeedback({
        type: "error",
        text: `Nominal pembayaran masih kurang ${formatRupiah(paymentSummary.shortfall)}.`,
      });
      return;
    }

    if (totals.discountApproval?.needsApproval && !supervisorApprovalToken) {
      if (
        !isOnline ||
        (typeof navigator !== "undefined" && !navigator.onLine)
      ) {
        setFeedback({
          type: "error",
          text: "Diskon melebihi batas kasir membutuhkan koneksi internet untuk otorisasi PIN Supervisor.",
        });
        return;
      }
      setShowDiscountPinModal(true);
      return;
    }

    const salePayload = {
      operationId,
      customerId: selectedCustomerId || null,
      items: enrichedCart.map((r) => ({
        productId: r.product.id,
        productUnitId: r.unit.id,
        qty: r.calc.qty.toFixed(3),
        discountAmount: r.calc.discountAmount.toFixed(2),
      })),
      discountTotal: totals.discountTotal.toFixed(2),
      taxTotal: totals.taxTotal.toFixed(2),
      payments: payments.map((p) => ({
        paymentMethod: p.method,
        amount: new Decimal(p.amount).toFixed(2),
        referenceNo: p.referenceNo.trim() || null,
      })),
      notes: notes.trim() || null,
      ...(supervisorApprovalToken ? { supervisorApprovalToken } : {}),
    };

    const saveOfflineFallback = async () => {
      const now = new Date();
      const nowIso = now.toISOString();
      const nowJakarta = formatJakartaDateTime(now);
      const timeTag = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
      const localReceiptNumber = `OFFLINE-${auth.store.code}-${auth.device!.deviceCode}-${timeTag}`;
      const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

      const previewSale: SaleDTO = {
        id: operationId,
        storeId: auth.store.id,
        storeCode: auth.store.code,
        storeName: auth.store.name,
        deviceId: auth.device!.id,
        deviceCode: auth.device!.deviceCode,
        deviceName: auth.device!.deviceName,
        shiftId: activeShift?.id ?? null,
        cashierUserId: auth.user.id,
        cashierName: auth.user.fullName,
        customerId: selectedCustomer?.id ?? null,
        customerName: selectedCustomer?.name ?? null,
        receiptNumber: localReceiptNumber,
        status: "COMPLETED",
        paymentStatus: "PAID",
        subtotal: totals.subtotal.toFixed(2),
        discountTotal: totals.discountTotal.toFixed(2),
        taxTotal: totals.taxTotal.toFixed(2),
        deliveryFee: "0.00",
        grandTotal: totals.grandTotal.toFixed(2),
        returnedTotal: "0.00",
        netGrandTotal: totals.grandTotal.toFixed(2),
        paidTotal: paymentSummary.totalPaid.toFixed(2),
        changeTotal: paymentSummary.change.toFixed(2),
        hasStockShortage: enrichedCart.some((r) => r.exceedsStock),
        notes: notes.trim() || null,
        soldAt: nowIso,
        soldAtJakarta: nowJakarta,
        items: enrichedCart.map((r, idx) => ({
          id: `${operationId}-item-${idx}`,
          productId: r.product.id,
          productUnitId: r.unit.id,
          productNameSnapshot: r.product.name,
          skuSnapshot: r.product.sku,
          unitNameSnapshot: r.unit.unitName,
          factorToBaseSnapshot: r.unit.factorToBase,
          qty: r.calc.qty.toFixed(3),
          qtyBase: r.calc.qtyBase.toFixed(3),
          returnedQty: "0.000",
          remainingQty: r.calc.qty.toFixed(3),
          unitPriceSnapshot: r.calc.effectiveUnitPrice.toFixed(2),
          costPriceSnapshot: new Decimal(r.product.costPrice)
            .mul(new Decimal(r.unit.factorToBase))
            .toFixed(2),
          discountAmount: r.calc.discountAmount.toFixed(2),
          lineTotal: r.calc.lineTotal.toFixed(2),
        })),
        payments: payments.map((p, idx) => ({
          id: `${operationId}-pay-${idx}`,
          paymentMethod: p.method,
          amount: new Decimal(p.amount).toFixed(2),
          referenceNo: p.referenceNo.trim() || null,
          paidAt: nowIso,
          paidAtJakarta: nowJakarta,
        })),
        returns: [],
      };

      const scopeKey = buildScopeKey(
        auth.tenant.id,
        auth.store.id,
        auth.user.id,
      );
      await offlineDb.enqueueOfflineSale({
        operationId,
        scopeKey,
        localReceiptNumber,
        status: "PENDING",
        attempts: 0,
        lastError: null,
        createdAt: nowIso,
        createdAtJakarta: nowJakarta,
        payload: salePayload,
        previewSale,
      });

      // Kurangi stok katalog lokal secara optimistik
      const nextProducts = applyOptimisticStockDeduction(
        products,
        enrichedCart.map((r) => ({
          productId: r.product.id,
          qtyBase: r.calc.qtyBase.toFixed(3),
        })),
      );
      setProducts(nextProducts);
      const existingCache = await offlineDb.loadCatalogCache(scopeKey);
      if (existingCache) {
        await offlineDb.saveCatalogCache({
          ...existingCache,
          products: nextProducts,
        });
      }

      await refreshOutbox(scopeKey);
      setActiveReceipt(previewSale);
      resetCart();
      setFeedback({
        type: "success",
        text: `Mode Offline: transaksi ${localReceiptNumber} disimpan di Antrean Offline dan akan otomatis tersinkron saat internet kembali.`,
      });
    };

    setSubmitting(true);
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOnline(false);
        await saveOfflineFallback();
        return;
      }

      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(salePayload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.code === "SUPERVISOR_PIN_REQUIRED") {
          setShowDiscountPinModal(true);
          return;
        }
        setFeedback({
          type: "error",
          text: json.message ?? "Gagal menyimpan transaksi penjualan.",
        });
        return;
      }

      const savedSale = json.data as SaleDTO;
      setIsOnline(true);
      setActiveReceipt(savedSale);
      resetCart();
      setFeedback({
        type: "success",
        text: json.message ?? `Transaksi ${savedSale.receiptNumber} berhasil.`,
      });
      // Segarkan stok katalog & ringkasan harian
      handleSyncNow(true);
    } catch {
      setIsOnline(false);
      if (totals.discountApproval?.needsApproval) {
        setFeedback({
          type: "error",
          text: "Koneksi terputus saat verifikasi diskon. Transaksi dengan diskon di atas batas kasir memerlukan koneksi internet.",
        });
        return;
      }
      // Koneksi putus saat kirim -> simpan aman ke Antrean Offline IndexedDB
      try {
        await saveOfflineFallback();
      } catch {
        setFeedback({
          type: "error",
          text: "Gagal terhubung ke server dan gagal menyimpan ke penyimpanan lokal browser.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  // Auto-dismiss notifikasi sukses setelah 3.5 detik agar tidak mengganggu kasir
  useEffect(() => {
    if (!feedback || feedback.type !== "success") return;
    const timer = window.setTimeout(() => {
      setFeedback(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  // Auto-sync nominal pas untuk pembayaran tunggal non-tunai (QRIS / TRANSFER) saat total keranjang berubah
  useEffect(() => {
    setPayments((prev) => {
      if (prev.length !== 1 || prev[0].method === "CASH") return prev;
      const expected = totals.grandTotal.gt(0)
        ? formatExactAmountInput(totals.grandTotal)
        : "";
      if (prev[0].amount === expected) return prev;
      return [{ ...prev[0], amount: expected }];
    });
  }, [totals.grandTotal]);

  const hasNonIntegerNonWeighableQty = useMemo(
    () =>
      enrichedCart.some(
        (r) => !r.product.isWeighable && !r.calc.qty.isInteger(),
      ),
    [enrichedCart],
  );

  const checkoutDisabledReason = useMemo(() => {
    if (!auth?.device) {
      return "Ikat perangkat kasir di menu Perangkat terlebih dahulu.";
    }
    if (!canCheckoutRole) {
      return `Peran ${auth.role} tidak memiliki akses transaksi kasir.`;
    }
    if (enrichedCart.length === 0) {
      return "Klik produk di sebelah kiri atau tekan F2 untuk scan barcode.";
    }
    if (hasNonIntegerNonWeighableQty) {
      return "Kuantitas produk non-timbangan harus berupa bilangan bulat.";
    }
    if (totals.hasStrictStockViolation) {
      return "Ada produk melebihi stok pada mode Stok Ketat.";
    }
    if (paymentSummary.hasNonCashOverpayment) {
      return "Total pembayaran non-tunai (QRIS/Transfer) tidak boleh melebihi total belanja.";
    }
    if (!paymentSummary.isSufficient) {
      return `Masukkan nominal bayar atau klik tombol "Uang Pas" (kurang ${formatRupiah(paymentSummary.shortfall)}).`;
    }
    return null;
  }, [
    auth?.device,
    auth?.role,
    canCheckoutRole,
    enrichedCart.length,
    hasNonIntegerNonWeighableQty,
    totals.hasStrictStockViolation,
    paymentSummary.hasNonCashOverpayment,
    paymentSummary.isSufficient,
    paymentSummary.shortfall,
  ]);

  const handleCheckoutRef = useRef<() => void>(() => {});
  handleCheckoutRef.current = () => {
    if (!submitting && !checkoutDisabledReason) {
      void handleCheckout();
    }
  };

  const openParkInputRef = useRef<() => void>(() => {});
  openParkInputRef.current = () => {
    if (enrichedCart.length > 0) {
      const cust = customers.find((c) => c.id === selectedCustomerId);
      setParkLabel(cust?.name ?? `Antrean #${heldCarts.length + 1}`);
      setShowParkInput(true);
    }
  };

  // Shortcut F8 (Parkir Keranjang), F9 (Langsung Proses Bayar) & Escape (Tutup modal/input cepat)
  useEffect(() => {
    function onFunctionKeys(e: KeyboardEvent) {
      if (e.key === "F9") {
        if (hasOpenModalRef.current) return;
        e.preventDefault();
        handleCheckoutRef.current();
      } else if (e.key === "F8") {
        if (hasOpenModalRef.current) return;
        e.preventDefault();
        openParkInputRef.current();
      } else if (e.key === "Escape") {
        if (showQuickCustomerModal) {
          e.preventDefault();
          setShowQuickCustomerModal(false);
        } else if (showParkInput) {
          e.preventDefault();
          setShowParkInput(false);
        }
      }
    }
    window.addEventListener("keydown", onFunctionKeys);
    return () => window.removeEventListener("keydown", onFunctionKeys);
  }, [showQuickCustomerModal, showParkInput]);

  if (loading) {
    return <PageSkeleton label="Memuat layar kasir POS..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                Gagal Memuat Layar Kasir
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {loadError ??
                  "Sesi kasir tidak dapat dimuat. Pastikan server aktif atau coba muat ulang."}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white transition hover:bg-emerald-800"
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Coba Muat Ulang
            </button>
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-3.5 px-3 py-3.5 sm:space-y-4 sm:px-4 sm:py-5 print:hidden"
      >
        {/* Baris Status Kasir & Ringkasan Harian */}
        <section className="flex flex-col gap-3 rounded-2xl border border-canvas-border bg-white px-3.5 py-3 shadow-2xs sm:px-5 sm:py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pine text-white shadow-xs">
              <ShoppingCart aria-hidden="true" className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-extrabold tracking-tight text-ink sm:text-lg">
                Kasir Penjualan (POS)
              </h1>
              <p className="truncate text-xs text-ink-muted">
                Outlet{" "}
                <strong className="font-mono text-ink">
                  [{auth.store.code}] {auth.store.name}
                </strong>{" "}
                ·{" "}
                <span className="font-semibold text-ink">
                  {auth.tenant.stockPolicy === "STRICT_STOCK"
                    ? "Stok Ketat"
                    : "Stok Fleksibel"}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 lg:flex-wrap lg:overflow-visible lg:pb-0">
            {/* Status Online/Offline & Tombol Sinkron */}
            <div
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-bold ${
                isOnline
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-300 bg-amber-50 text-amber-900"
              }`}
              title={
                lastSyncedAt
                  ? `Terakhir sinkron: ${formatJakartaDateTime(lastSyncedAt)}`
                  : "Belum tersinkron"
              }
            >
              {isOnline ? (
                <Wifi aria-hidden="true" className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <WifiOff aria-hidden="true" className="h-3.5 w-3.5 text-amber-800" />
              )}
              <span>{isOnline ? "Online" : "Mode Offline"}</span>
              {isOnline && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => handleSyncNow(false)}
                  aria-label="Sinkronkan katalog dan antrean sekarang"
                  title="Sinkronkan katalog & antrean sekarang"
                  className="-mr-2 ml-1 flex h-11 w-11 items-center justify-center rounded-lg bg-white text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                  />
                </button>
              )}
            </div>

            {/* Tombol Antrean Offline */}
            {outboxItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOutboxModal(true)}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-extrabold transition ${
                  outboxItems.some((i) => i.status === "FAILED")
                    ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                    : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                }`}
              >
                <CloudOff aria-hidden="true" className="h-4 w-4" />
                <span>Antrean ({outboxItems.length})</span>
              </button>
            )}

            {todaySummary && (
              <div className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs">
                <div>
                  <span className="text-slate-600">Hari Ini: </span>
                  <strong className="text-slate-900">
                    {todaySummary.completedTransactions} struk
                  </strong>
                </div>
                <span aria-hidden="true" className="text-slate-300">
                  |
                </span>
                <div>
                  <span className="text-slate-600">Omzet: </span>
                  <strong className="text-emerald-700">
                    {formatRupiah(todaySummary.grossRevenue)}
                  </strong>
                </div>
              </div>
            )}

            {/* Status Shift Kasir */}
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => setShowShiftModal(true)}
              className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-extrabold transition disabled:opacity-50 ${
                activeShift
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
              }`}
              title={
                activeShift
                  ? `Shift ${activeShift.shiftNumber} aktif, klik untuk kas masuk/keluar atau tutup shift`
                  : "Buka shift kasir & catat modal awal laci"
              }
            >
              <Wallet aria-hidden="true" className="h-4 w-4" />
              <span>
                {activeShift
                  ? `Shift (${activeShift.shiftNumber.slice(-3)})`
                  : "Buka Shift"}
              </span>
            </button>

            {/* Tombol Keranjang Diparkir */}
            <button
              type="button"
              onClick={() => setShowHeldCartsModal(true)}
              className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-extrabold transition ${
                heldCarts.length > 0
                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <PauseCircle aria-hidden="true" className="h-4 w-4" />
              <span>Diparkir ({heldCarts.length})</span>
            </button>

            <button
              type="button"
              disabled={!isOnline}
              onClick={() => setShowHistoryModal(true)}
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-50"
            >
              <History aria-hidden="true" className="h-4 w-4" />
              <span>Riwayat</span>
            </button>
          </div>
        </section>

        {/* Peringatan Jika Perangkat Belum Diikat */}
        {!auth.device && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-amber-900">
            <div className="flex items-center gap-3">
              <MonitorSmartphone
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-amber-800"
              />
              <div className="text-xs">
                <div className="font-extrabold">
                  Terminal Kasir Belum Terhubung
                </div>
                <p className="mt-0.5 text-amber-800">
                  Setiap transaksi POS wajib tercatat pada perangkat kasir aktif
                  untuk penomoran struk dan jejak audit.
                </p>
              </div>
            </div>
            <Link
              href="/devices"
              className="inline-flex min-h-11 items-center rounded-xl bg-amber-700 px-4 text-xs font-bold text-white transition hover:bg-amber-800"
            >
              Ikat Perangkat Sekarang
            </Link>
          </div>
        )}

        {/* Peringatan Role Non-Kasir */}
        {!canCheckoutRole && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-xs font-semibold text-red-800">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>
              Akun Anda berperan sebagai <strong>{auth.role}</strong>. Hanya
              OWNER, ADMIN, atau CASHIER yang dapat memproses pembayaran kasir.
            </span>
          </div>
        )}

        {/* Notifikasi Error (inline tetap terlihat sampai ditutup) */}
        {feedback && feedback.type === "error" && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi error"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-800 hover:bg-red-100"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Toast Sukses Mengambang (posisinya aman di atas bottom nav mobile) */}
        {feedback && feedback.type === "success" && (
          <div
            role="status"
            aria-live="polite"
            className="fixed right-3 bottom-36 left-3 z-40 flex items-center justify-between gap-2.5 rounded-xl border border-emerald-400 bg-slate-900 py-2 pr-2 pl-4 text-xs font-bold text-white shadow-xl sm:right-5 sm:left-auto sm:max-w-sm lg:bottom-5 print:hidden"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-emerald-400"
              />
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi sukses"
              className="ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Switcher Tab Katalog / Keranjang Khusus HP & Tablet (< lg) */}
        <div
          role="tablist"
          aria-label="Tampilan kasir mobile"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-canvas-border bg-white p-1.5 shadow-2xs lg:hidden"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePosTab === "catalog"}
            onClick={() => setMobilePosTab("catalog")}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-extrabold transition ${
              mobilePosTab === "catalog"
                ? "bg-emerald-700 text-white shadow-2xs"
                : "text-slate-700 hover:bg-surface-muted"
            }`}
          >
            <Package aria-hidden="true" className="h-4 w-4" />
            <span>Katalog ({filteredProducts.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePosTab === "cart"}
            onClick={() => setMobilePosTab("cart")}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-extrabold transition ${
              mobilePosTab === "cart"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-700 hover:bg-surface-muted"
            }`}
          >
            <ShoppingCart aria-hidden="true" className="h-4 w-4" />
            <span>Keranjang &amp; Bayar</span>
            {enrichedCart.length > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                  mobilePosTab === "cart"
                    ? "bg-emerald-700 text-white"
                    : "bg-emerald-100 text-emerald-900"
                }`}
              >
                {enrichedCart.length}
              </span>
            )}
          </button>
        </div>

        {/* Grid Utama: Katalog (Kiri) + Keranjang & Pembayaran (Kanan) */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* PANEL KIRI: PENCARIAN BARCODE & KATALOG */}
          <section
            className={`${
              mobilePosTab === "catalog" ? "flex" : "hidden"
            } flex-col space-y-4 lg:col-span-7 lg:flex ${
              enrichedCart.length > 0 ? "pb-18 lg:pb-0" : ""
            }`}
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Barcode
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-emerald-700"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    aria-label="Scan barcode produk atau cari nama dan SKU"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Scan barcode produk/dus atau ketik nama/SKU... (F2)"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 pr-12 pl-10 text-sm font-medium text-slate-900 transition focus:border-emerald-700 focus:bg-white"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Hapus pencarian"
                      className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="flex min-h-12 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800"
                >
                  <Search aria-hidden="true" className="h-4 w-4" />
                  <span className="hidden sm:inline">Cari / Scan</span>
                </button>
              </form>

              {/* Filter Kategori */}
              {categories.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      aria-pressed={selectedCategory === cat}
                      className={`min-h-11 rounded-lg px-3.5 text-xs font-bold transition ${
                        selectedCategory === cat
                          ? "bg-emerald-700 text-white shadow-2xs"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {cat === "ALL" ? "Semua Kategori" : cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Grid Produk */}
            {products.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <Package
                  aria-hidden="true"
                  className="mx-auto h-10 w-10 text-slate-500"
                />
                <div className="mt-3 text-sm font-extrabold text-slate-800">
                  Belum Ada Produk di Katalog
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Tambahkan barang terlebih dahulu di menu Produk &amp; Stok agar
                  dapat dijual di layar kasir.
                </p>
                <Link
                  href="/products"
                  className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Buka Produk &amp; Stok
                </Link>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm font-semibold text-slate-600">
                Tidak ada produk yang cocok dengan &ldquo;{search}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3">
                {filteredProducts.map((product) => {
                  const defaultUnit = getDefaultUnit(product);
                  const qtyOnHandDec = new Decimal(
                    product.stockBalance?.qtyOnHand ?? "0",
                  );
                  const reservedQtyDec = new Decimal(
                    product.stockBalance?.reservedQty ?? "0",
                  );
                  const freeStockDec = qtyOnHandDec
                    .minus(reservedQtyDec)
                    .toDecimalPlaces(3);
                  const hasReserved = reservedQtyDec.gt(0);
                  const isLow =
                    freeStockDec.lte(new Decimal(product.minStockAlert)) ||
                    product.stockBalance?.hasShortage;
                  const isNegative = freeStockDec.isNegative();
                  const hasTiers = product.priceTiers.length > 0;

                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addToCart(product)}
                      className="group flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-2xs transition hover:border-emerald-700 hover:shadow-md active:scale-[0.99] sm:p-3.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {product.category}
                          </span>
                          <div className="flex items-center gap-1">
                            {product.isWeighable && (
                              <span
                                title="Barang timbangan (desimal)"
                                aria-label="Barang timbangan"
                                className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
                              >
                                <Scale aria-hidden="true" className="h-3 w-3" />
                              </span>
                            )}
                            {hasTiers && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                <Tag aria-hidden="true" className="h-2.5 w-2.5" />
                                Grosir
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 line-clamp-2 text-sm font-extrabold text-slate-900 group-hover:text-emerald-700">
                          {product.name}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                          {product.sku}
                        </div>
                      </div>

                      <div className="mt-3 border-t border-slate-100 pt-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="text-sm font-extrabold text-emerald-700">
                            {defaultUnit
                              ? formatRupiah(defaultUnit.sellPrice)
                              : formatRupiah(product.baseSellPrice)}
                          </div>
                          <span className="text-[11px] font-semibold text-slate-600">
                            /{defaultUnit?.unitName ?? product.baseUnit}
                          </span>
                        </div>

                        <div className="mt-1.5 flex items-center justify-between text-[11px]">
                          <span
                            className={`font-bold ${
                              isNegative
                                ? "text-red-600"
                                : isLow
                                  ? "text-amber-700"
                                  : "text-slate-600"
                            }`}
                          >
                            {hasReserved ? "Bebas: " : "Stok: "}
                            {formatStock(
                              hasReserved
                                ? freeStockDec.toFixed(3)
                                : qtyOnHandDec.toFixed(3),
                            )}{" "}
                            {product.baseUnit}
                          </span>
                          {product.units.length > 1 && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                              {product.units.length} satuan
                            </span>
                          )}
                        </div>
                        {hasReserved && (
                          <div className="mt-0.5 text-[10px] font-semibold text-amber-800">
                            Ditahan online:{" "}
                            {formatStock(reservedQtyDec.toFixed(3))}{" "}
                            {product.baseUnit}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* PANEL KANAN: KERANJANG & PEMBAYARAN */}
          <section
            className={`${
              mobilePosTab === "cart" ? "block" : "hidden"
            } lg:col-span-5 lg:block`}
          >
            <div className="flex flex-col overflow-hidden rounded-2xl border border-canvas-border border-t-4 border-t-emerald-700 bg-white shadow-sm lg:sticky lg:top-20">
              {/* Header Keranjang */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <ShoppingCart
                    aria-hidden="true"
                    className="h-4 w-4 text-emerald-700"
                  />
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Keranjang Belanja
                  </h2>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                    {enrichedCart.length} baris
                  </span>
                </div>
                {enrichedCart.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const cust = customers.find(
                          (c) => c.id === selectedCustomerId,
                        );
                        setParkLabel(
                          cust?.name ?? `Antrean #${heldCarts.length + 1}`,
                        );
                        setShowParkInput((prev) => !prev);
                      }}
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
                    >
                      <PauseCircle aria-hidden="true" className="h-3.5 w-3.5" />
                      Parkir (F8)
                    </button>
                    <button
                      type="button"
                      onClick={resetCart}
                      className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-xs font-bold text-red-600 transition hover:bg-red-50 hover:text-red-700"
                    >
                      Kosongkan
                    </button>
                  </div>
                )}
              </div>

              {/* Bar Input Label Parkir Keranjang */}
              {showParkInput && enrichedCart.length > 0 && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    parkCurrentCart(parkLabel);
                  }}
                  className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5"
                >
                  <input
                    type="text"
                    autoFocus
                    aria-label="Label antrean parkir keranjang"
                    value={parkLabel}
                    onChange={(e) => setParkLabel(e.target.value)}
                    placeholder="Label antrean (mis. Warung Pak Budi)"
                    className="min-h-11 flex-1 rounded-lg border border-amber-300 bg-white px-3 text-xs font-bold text-slate-900 focus:border-amber-700"
                  />
                  <button
                    type="submit"
                    className="min-h-11 rounded-lg bg-amber-700 px-3.5 text-xs font-bold text-white hover:bg-amber-800"
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowParkInput(false)}
                    aria-label="Batal parkir keranjang"
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-amber-900 hover:bg-amber-100"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                </form>
              )}

              {/* Pemilih Pelanggan (Opsional) */}
              <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Users
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-slate-600"
                  />
                  <select
                    aria-label="Pilih Pelanggan"
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 focus:border-emerald-700"
                  >
                    <option value="">Pelanggan Umum (Tanpa Member)</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.code}] {c.name}
                        {c.phoneWhatsapp ? ` (${c.phoneWhatsapp})` : ""}
                      </option>
                    ))}
                  </select>
                  {canCheckoutRole && (
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => {
                        setQuickCustError(null);
                        setShowQuickCustomerModal(true);
                      }}
                      title={
                        isOnline
                          ? "Tambah pelanggan baru"
                          : "Butuh koneksi internet"
                      }
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
                      Baru
                    </button>
                  )}
                </div>
              </div>

              {/* Daftar Item Keranjang */}
              <div className="divide-y divide-slate-100 px-4 lg:max-h-[42vh] lg:overflow-y-auto">
                {enrichedCart.length === 0 ? (
                  <div className="py-12 text-center">
                    <ShoppingCart
                      aria-hidden="true"
                      className="mx-auto h-9 w-9 text-slate-500"
                    />
                    <p className="mt-2 text-xs font-semibold text-slate-600">
                      Keranjang masih kosong. Klik produk di sebelah kiri atau
                      scan barcode.
                    </p>
                  </div>
                ) : (
                  enrichedCart.map(
                    ({
                      item,
                      product,
                      unit,
                      calc,
                      reservedQty,
                      freeStock,
                      exceedsStock,
                    }) => (
                      <div key={item.lineKey} className="space-y-2 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-extrabold text-slate-900">
                              {product.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              {calc.appliedTierLabel ? (
                                <>
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-extrabold text-emerald-800">
                                    {calc.appliedTierLabel}
                                  </span>
                                  <span className="text-slate-600 line-through">
                                    {formatRupiah(calc.normalUnitPrice)}
                                  </span>
                                  <span className="font-bold text-emerald-700">
                                    {formatRupiah(calc.effectiveUnitPrice)}
                                  </span>
                                </>
                              ) : (
                                <span className="font-semibold text-slate-600">
                                  {formatRupiah(calc.effectiveUnitPrice)} /{" "}
                                  {unit.unitName}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeCartItem(item.lineKey)}
                            aria-label={`Hapus ${product.name} dari keranjang`}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-red-50 hover:text-red-600"
                            title="Hapus baris"
                          >
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>

                        {/* Baris Kontrol Satuan, Qty & Subtotal */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            aria-label={`Satuan untuk ${product.name}`}
                            value={unit.id}
                            onChange={(e) =>
                              updateCartItem(item.lineKey, {
                                productUnitId: e.target.value,
                              })
                            }
                            className="min-h-11 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 focus:border-emerald-700"
                          >
                            {product.units.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.unitName} ({formatRupiah(u.sellPrice)})
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Kurangi jumlah ${product.name}`}
                              onClick={() =>
                                stepCartQty(
                                  item.lineKey,
                                  product.isWeighable ? -0.5 : -1,
                                )
                              }
                              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                            >
                              <Minus aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              aria-label={`Jumlah ${product.name}`}
                              step={product.isWeighable ? "0.001" : "1"}
                              min={product.isWeighable ? "0.001" : "1"}
                              inputMode={
                                product.isWeighable ? "decimal" : "numeric"
                              }
                              value={item.qty}
                              onChange={(e) =>
                                updateCartItem(item.lineKey, {
                                  qty: e.target.value,
                                })
                              }
                              className="h-11 w-16 rounded-lg border border-slate-300 bg-white text-center text-xs font-extrabold text-slate-900 focus:border-emerald-700"
                            />
                            <button
                              type="button"
                              aria-label={`Tambah jumlah ${product.name}`}
                              onClick={() =>
                                stepCartQty(
                                  item.lineKey,
                                  product.isWeighable ? 0.5 : 1,
                                )
                              }
                              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                            >
                              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="ml-auto text-right">
                            <div className="text-sm font-extrabold text-slate-900">
                              {formatRupiah(calc.lineTotal)}
                            </div>
                            {Number(unit.factorToBase) !== 1 && (
                              <div className="text-[11px] text-slate-600">
                                = {formatStock(calc.qtyBase.toFixed(3))}{" "}
                                {product.baseUnit}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Diskon Per Item */}
                        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[11px]">
                          <label
                            htmlFor={`item-disc-${item.lineKey}`}
                            className="font-semibold text-slate-600"
                          >
                            Diskon Item (Rp)
                          </label>
                          <div className="flex items-center gap-1.5">
                            {calc.discountAmount.gt(0) && (
                              <span className="font-semibold text-emerald-700">
                                -{formatRupiah(calc.discountAmount)}
                              </span>
                            )}
                            <input
                              id={`item-disc-${item.lineKey}`}
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              value={item.discountAmount}
                              onChange={(e) =>
                                updateCartItem(item.lineKey, {
                                  discountAmount: e.target.value,
                                })
                              }
                              className="h-9 w-28 rounded-lg border border-slate-300 bg-white px-2 text-right text-xs font-bold text-slate-900 focus:border-emerald-700"
                            />
                          </div>
                        </div>

                        {/* Peringatan Stok Kurang */}
                        {exceedsStock && (
                          <div
                            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              auth.tenant.stockPolicy === "STRICT_STOCK"
                                ? "bg-red-50 text-red-700"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            <AlertTriangle
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0"
                            />
                            <span>
                              {auth.tenant.stockPolicy === "STRICT_STOCK"
                                ? reservedQty.gt(0)
                                  ? `Stok bebas kurang! Tersedia ${formatStock(Decimal.max(0, freeStock).toFixed(3))} ${product.baseUnit} (ditahan online: ${formatStock(reservedQty.toFixed(3))})`
                                  : `Stok kurang! Sisa ${formatStock(freeStock.toFixed(3))} ${product.baseUnit}`
                                : reservedQty.gt(0)
                                  ? `Melebihi stok bebas (${formatStock(freeStock.toFixed(3))} ${product.baseUnit}, ditahan online: ${formatStock(reservedQty.toFixed(3))}), akan tercatat minus`
                                  : `Melebihi stok tercatat (${formatStock(freeStock.toFixed(3))} ${product.baseUnit}), akan tercatat minus`}
                            </span>
                          </div>
                        )}
                      </div>
                    ),
                  )
                )}
              </div>

              {/* Ringkasan & Pembayaran */}
              <div className="space-y-3 border-t border-slate-200 bg-slate-50/80 p-4">
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-bold text-slate-900">
                      {formatRupiah(totals.subtotal)}
                    </span>
                  </div>

                  {totals.totalTierSavings.gt(0) && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Hemat Harga Grosir</span>
                      <span className="font-bold">
                        -{formatRupiah(totals.totalTierSavings)}
                      </span>
                    </div>
                  )}

                  {totals.itemDiscountTotal.gt(0) && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Total Diskon Item</span>
                      <span className="font-bold">
                        -{formatRupiah(totals.itemDiscountTotal)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="order-discount"
                      className="text-slate-600"
                    >
                      Diskon Tambahan (Rp)
                    </label>
                    <input
                      id="order-discount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={orderDiscount}
                      onChange={(e) => setOrderDiscount(e.target.value)}
                      className="min-h-11 w-32 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-xs font-bold text-slate-900 focus:border-emerald-700"
                    />
                  </div>

                  {auth.tenant.taxEnabled && (
                    <div className="flex justify-between text-slate-700">
                      <span>
                        PPN ({Number(auth.tenant.taxRatePct ?? 0)}%)
                      </span>
                      <span className="font-bold text-slate-900">
                        +{formatRupiah(totals.taxTotal)}
                      </span>
                    </div>
                  )}

                  {totals.discountApproval?.needsApproval && (
                    <div className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
                      <ShieldCheck
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span>
                        Diskon {totals.discountApproval.discountPct.toFixed(1)}%
                        melampaui batas kasir (
                        {Number(auth.tenant.cashierMaxDiscountPct ?? 0)}%).
                        Perlu PIN Supervisor saat bayar.
                      </span>
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-between rounded-xl bg-pine px-3.5 py-2.5 text-white">
                    <span className="text-xs font-bold text-[#d8ede4]">
                      Total Bayar
                    </span>
                    <span className="font-display text-xl font-extrabold tabular-nums text-white">
                      {formatRupiah(totals.grandTotal)}
                    </span>
                  </div>
                </div>

                {/* Metode Pembayaran Cepat (Utama) */}
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-700">
                      Pembayaran
                    </span>
                    <button
                      type="button"
                      onClick={addSplitPayment}
                      className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                    >
                      + Split Payment
                    </button>
                  </div>

                  {/* Pilihan Cepat Metode Baris Pertama */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "CASH", label: "Tunai", icon: Banknote },
                        { id: "QRIS", label: "QRIS", icon: QrCode },
                        { id: "TRANSFER", label: "Transfer", icon: CreditCard },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = payments[0]?.method === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPrimaryPaymentMethod(m.id)}
                          aria-pressed={active}
                          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition ${
                            active
                              ? "border-emerald-700 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Daftar Baris Pembayaran */}
                  <div className="space-y-2">
                    {payments.map((entry, idx) => (
                      <div key={entry.id} className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          {idx > 0 && (
                            <select
                              aria-label={`Metode pembayaran baris ${idx + 1}`}
                              value={entry.method}
                              onChange={(e) =>
                                updatePaymentEntry(entry.id, {
                                  method: e.target.value as PaymentMethod,
                                })
                              }
                              className="min-h-11 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 focus:border-emerald-700"
                            >
                              <option value="CASH">Tunai</option>
                              <option value="QRIS">QRIS</option>
                              <option value="TRANSFER">Transfer</option>
                            </select>
                          )}
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`Nominal pembayaran ${entry.method} baris ${idx + 1}`}
                            placeholder={`Nominal ${entry.method}`}
                            value={entry.amount}
                            onChange={(e) =>
                              updatePaymentEntry(entry.id, {
                                amount: e.target.value,
                              })
                            }
                            className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-extrabold text-slate-900 focus:border-emerald-700"
                          />
                          {idx === 0 ? (
                            <button
                              type="button"
                              onClick={setExactPayment}
                              className="min-h-11 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
                            >
                              Uang Pas
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => removePaymentEntry(entry.id)}
                              aria-label={`Hapus metode pembayaran baris ${idx + 1}`}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                            >
                              <X aria-hidden="true" className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        {entry.method !== "CASH" && (
                          <input
                            type="text"
                            aria-label={`Nomor referensi pembayaran ${entry.method} baris ${idx + 1}`}
                            value={entry.referenceNo}
                            onChange={(e) =>
                              updatePaymentEntry(entry.id, {
                                referenceNo: e.target.value,
                              })
                            }
                            placeholder="No. Referensi / Bukti Transfer (opsional)"
                            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 focus:border-emerald-700 focus:bg-white"
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Tombol Nominal Tunai Cepat */}
                  {payments[0]?.method === "CASH" && (
                    <div className="grid grid-cols-4 gap-1.5">
                      {QUICK_CASH_NOMINALS.map((nom) => (
                        <button
                          key={nom}
                          type="button"
                          onClick={() =>
                            updatePaymentEntry(payments[0].id, {
                              amount: String(nom),
                            })
                          }
                          className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                        >
                          {nom / 1000}rb
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Status Kembalian / Kurang */}
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                    {paymentSummary.hasNonCashOverpayment ? (
                      <>
                        <span className="font-bold text-red-600">
                          Non-Tunai Berlebih
                        </span>
                        <span className="font-extrabold text-red-600">
                          Melebihi total belanja
                        </span>
                      </>
                    ) : paymentSummary.shortfall.gt(0) ? (
                      <>
                        <span className="font-bold text-red-600">
                          Kurang Bayar
                        </span>
                        <span className="font-extrabold text-red-600">
                          {formatRupiah(paymentSummary.shortfall)}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-bold text-slate-600">
                          Kembalian
                        </span>
                        <span className="text-sm font-extrabold text-emerald-700">
                          {formatRupiah(paymentSummary.change)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Catatan Opsional */}
                <input
                  type="text"
                  aria-label="Catatan struk (opsional)"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan struk (opsional, misal: titip ambil sore)"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-800 focus:border-emerald-700"
                />

                {/* Tombol Proses Pembayaran */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={submitting || Boolean(checkoutDisabledReason)}
                    onClick={() => void handleCheckout()}
                    className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-extrabold text-white shadow-sm transition hover:bg-copper-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted"
                  >
                    <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
                    <span>
                      {submitting
                        ? "Menyimpan Transaksi..."
                        : `Bayar & Selesaikan (${formatRupiah(totals.grandTotal)}) • F9`}
                    </span>
                  </button>

                  {checkoutDisabledReason && (
                    <p className="text-center text-[11px] font-semibold text-amber-800">
                      {checkoutDisabledReason}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Bilah Ringkasan Bayar Melayang Khusus HP saat di tab Katalog */}
        {mobilePosTab === "catalog" && enrichedCart.length > 0 && (
          <div className="fixed right-3 bottom-19 left-3 z-20 lg:hidden print:hidden">
            <button
              type="button"
              onClick={() => setMobilePosTab("cart")}
              className="flex min-h-13 w-full items-center justify-between gap-3 rounded-2xl bg-pine px-4 text-left text-white shadow-xl ring-1 ring-white/15 transition active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-copper text-xs font-extrabold text-white">
                  {enrichedCart.length}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#d8ede4]">
                    Total Keranjang
                  </div>
                  <div className="font-display truncate text-sm font-extrabold tabular-nums">
                    {formatRupiah(totals.grandTotal)}
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-xl bg-copper px-3.5 py-2 text-xs font-extrabold text-white">
                Lihat &amp; Bayar
              </span>
            </button>
          </div>
        )}
      </main>

      {/* Modal Struk Penjualan */}
      {activeReceipt && (
        <ReceiptModal
          sale={activeReceipt}
          tenantName={auth.tenant.name}
          tenantTagline={auth.tenant.tagline}
          receiptAddress={auth.store.address || auth.tenant.address}
          receiptPhone={auth.store.phone || auth.tenant.phone}
          receiptFooter={auth.tenant.receiptFooter}
          showStoreContact={auth.tenant.showStoreContactOnReceipt ?? true}
          onlineShopPath={
            auth.store.isOnlineEnabled ? `/shop/${auth.tenant.slug}` : null
          }
          canVoid={
            !activeReceipt.receiptNumber.startsWith("OFFLINE-") &&
            (canVoidRole || auth.role === "CASHIER")
          }
          requireSupervisorPin={!canVoidRole}
          onClose={() => {
            setActiveReceipt(null);
            focusBarcodeInput();
          }}
          onVoided={(updated) => {
            setActiveReceipt(updated);
            handleSyncNow(true);
          }}
        />
      )}

      {/* Modal PIN Supervisor untuk Otorisasi Diskon Kasir */}
      {showDiscountPinModal && (
        <SupervisorPinModal
          scope="DISCOUNT"
          title="Otorisasi Diskon Kasir"
          description={`Total diskon ${formatRupiah(totals.discountApproval?.totalDiscount ?? 0)} (${totals.discountApproval?.discountPct.toFixed(1) ?? "0"}%) melampaui batas kasir (${Number(auth.tenant.cashierMaxDiscountPct ?? 0)}%). Minta OWNER atau ADMIN memasukkan PIN 6 digit.`}
          onClose={() => setShowDiscountPinModal(false)}
          onApproved={(approval) => {
            setShowDiscountPinModal(false);
            void handleCheckout(approval.approvalToken);
          }}
        />
      )}

      {/* Modal Antrean Transaksi Offline */}
      {showOutboxModal && (
        <OfflineOutboxModal
          items={outboxItems}
          isOnline={isOnline}
          syncing={syncing}
          canApprovePriceDrift={
            auth.role === "OWNER" || auth.role === "ADMIN"
          }
          onClose={() => setShowOutboxModal(false)}
          onSyncNow={() => handleSyncNow(false)}
          onRetryFailed={async (opId) => {
            await offlineDb.updateOutboxItem(opId, {
              status: "PENDING",
              lastError: null,
              errorCode: null,
              priceDrift: null,
              resolvePriceDrift: "NONE",
            });
            await refreshOutbox(
              buildScopeKey(auth.tenant.id, auth.store.id, auth.user.id),
            );
            await handleSyncNow(false);
          }}
          onAcceptPriceDrift={async (opId) => {
            await offlineDb.updateOutboxItem(opId, {
              status: "PENDING",
              lastError: null,
              resolvePriceDrift: "ADJUST_DISCOUNT",
            });
            await refreshOutbox(
              buildScopeKey(auth.tenant.id, auth.store.id, auth.user.id),
            );
            await handleSyncNow(false);
          }}
          onRemoveItem={async (opId) => {
            await offlineDb.removeOutboxItem(opId);
            await refreshOutbox(
              buildScopeKey(auth.tenant.id, auth.store.id, auth.user.id),
            );
          }}
          onPreviewReceipt={(sale) => {
            setShowOutboxModal(false);
            setActiveReceipt(sale);
          }}
        />
      )}

      {/* Modal Riwayat Transaksi */}
      {showHistoryModal && (
        <SalesHistoryModal
          storeCode={auth.store.code}
          onClose={() => setShowHistoryModal(false)}
          onSelectSale={(sale) => {
            setShowHistoryModal(false);
            setActiveReceipt(sale);
          }}
        />
      )}

      {/* Modal Shift Kasir (Buka / Kas Masuk-Keluar / Tutup Laci) */}
      {showShiftModal && (
        <ShiftDrawerModal
          tenantName={auth.tenant.name}
          storeCode={auth.store.code}
          storeName={auth.store.name}
          deviceCode={auth.device?.deviceCode ?? null}
          shift={activeShift}
          canOperate={canCheckoutRole}
          onClose={() => setShowShiftModal(false)}
          onShiftChanged={(nextShift) => {
            setActiveShift(nextShift);
          }}
        />
      )}

      {/* Modal Daftar Keranjang Diparkir */}
      {showHeldCartsModal && (
        <HeldCartsModal
          heldCarts={heldCarts}
          hasActiveCart={enrichedCart.length > 0}
          onClose={() => setShowHeldCartsModal(false)}
          onResume={resumeHeldCart}
          onDelete={deleteHeldCart}
        />
      )}

      {/* Modal Tambah Cepat Pelanggan di Layar Kasir */}
      {showQuickCustomerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-customer-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div className="flex items-center gap-2">
                <UserPlus
                  aria-hidden="true"
                  className="h-4 w-4 text-emerald-700"
                />
                <h2
                  id="quick-customer-title"
                  className="text-sm font-extrabold text-slate-900"
                >
                  Tambah Pelanggan Cepat
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickCustomerModal(false)}
                aria-label="Tutup modal tambah pelanggan cepat"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleQuickCreateCustomer}
              className="space-y-3.5 p-5"
            >
              {quickCustError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700"
                >
                  {quickCustError}
                </div>
              )}

              <div>
                <label
                  htmlFor="quick-cust-name"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Nama Pelanggan / Warung *
                </label>
                <input
                  id="quick-cust-name"
                  type="text"
                  required
                  minLength={2}
                  value={quickCustName}
                  onChange={(e) => setQuickCustName(e.target.value)}
                  placeholder="Contoh: Warung Pak Joko"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-cust-phone"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Nomor WhatsApp (opsional)
                </label>
                <input
                  id="quick-cust-phone"
                  type="text"
                  value={quickCustPhone}
                  onChange={(e) => setQuickCustPhone(e.target.value)}
                  placeholder="081234567890"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="quick-cust-address"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Alamat (opsional)
                </label>
                <input
                  id="quick-cust-address"
                  type="text"
                  value={quickCustAddress}
                  onChange={(e) => setQuickCustAddress(e.target.value)}
                  placeholder="Jl. Merdeka No. 12"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowQuickCustomerModal(false)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingQuickCust}
                  className="min-h-11 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {savingQuickCust ? "Menyimpan..." : "Simpan & Pilih"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
