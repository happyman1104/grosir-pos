"use client";

import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  ClipboardCheck,
  Download,
  Globe,
  History,
  ImagePlus,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ProductExcelImportModal } from "@/components/inventory/ProductExcelImportModal";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { calculateMovingAverageCost } from "@/features/inventory/costing";
import { canViewCostPrice } from "@/features/inventory/redact";
import type { VerifiedAuthContext } from "@/types/auth";
import type {
  ProductCatalogItemDTO,
  StockMovementDTO,
} from "@/types/inventory";

interface UnitFormRow {
  id?: string;
  unitName: string;
  barcode: string;
  factorToBase: string;
  sellPrice: string;
  isBaseUnit: boolean;
  isDefaultSaleUnit: boolean;
}

interface TierFormRow {
  unitName: string;
  minQty: string;
  maxQty: string;
  price: string;
  tierLabel: string;
  storeSpecific: boolean;
}

function formatRupiah(value: string): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export default function ProductsPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [products, setProducts] = useState<ProductCatalogItemDTO[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ACTIVE" | "ARCHIVED" | "ALL"
  >("ACTIVE");
  const [quickFilter, setQuickFilter] = useState<
    "ALL" | "LOW_STOCK" | "WEIGHABLE"
  >("ALL");
  const [showImportModal, setShowImportModal] = useState(false);
  const [exportingCatalog, setExportingCatalog] = useState(false);
  const [togglingStatusId, setTogglingStatusId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const productsAbortRef = useRef<AbortController | null>(null);

  // State Modal Tambah / Edit Produk
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] =
    useState<ProductCatalogItemDTO | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productModalError, setProductModalError] = useState<string | null>(
    null,
  );

  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Sembako");
  const [imageUrl, setImageUrl] = useState("");
  const [isOnlineVisible, setIsOnlineVisible] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [baseUnit, setBaseUnit] = useState("PCS");
  const [isWeighable, setIsWeighable] = useState(false);
  const [costPrice, setCostPrice] = useState("0");
  const [baseSellPrice, setBaseSellPrice] = useState("0");
  const [minStockAlert, setMinStockAlert] = useState("10");
  const [initialStockQty, setInitialStockQty] = useState("0");
  const [units, setUnits] = useState<UnitFormRow[]>([]);
  const [priceTiers, setPriceTiers] = useState<TierFormRow[]>([]);

  // State Modal Penyesuaian Stok
  const [adjustProduct, setAdjustProduct] =
    useState<ProductCatalogItemDTO | null>(null);
  const [adjustUnitId, setAdjustUnitId] = useState<string>("");
  const [adjustType, setAdjustType] = useState<string>("PURCHASE_IN");
  const [adjustQty, setAdjustQty] = useState<string>("1");
  const [adjustCost, setAdjustCost] = useState<string>("");
  const [adjustUpdateCost, setAdjustUpdateCost] = useState<boolean>(true);
  const [adjustNotes, setAdjustNotes] = useState<string>("");
  const [savingAdjust, setSavingAdjust] = useState(false);
  const [adjustModalError, setAdjustModalError] = useState<string | null>(null);

  // State Modal Transfer Stok Antar Cabang
  const [transferProduct, setTransferProduct] =
    useState<ProductCatalogItemDTO | null>(null);
  const [transferTargetStoreId, setTransferTargetStoreId] = useState<string>("");
  const [transferUnitId, setTransferUnitId] = useState<string>("");
  const [transferQty, setTransferQty] = useState<string>("1");
  const [transferNotes, setTransferNotes] = useState<string>("");
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [transferModalError, setTransferModalError] = useState<string | null>(
    null,
  );

  // State Modal Kartu Stok (Ledger History)
  const [ledgerProduct, setLedgerProduct] =
    useState<ProductCatalogItemDTO | null>(null);
  const [movements, setMovements] = useState<StockMovementDTO[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const statusFilterRef = useRef<"ACTIVE" | "ARCHIVED" | "ALL">(statusFilter);
  statusFilterRef.current = statusFilter;

  const fetchProducts = useCallback(
    async (
      searchKeyword = "",
      targetStatus: "ACTIVE" | "ARCHIVED" | "ALL" = statusFilterRef.current,
    ) => {
      productsAbortRef.current?.abort();
      const controller = new AbortController();
      productsAbortRef.current = controller;

      setLoadingProducts(true);
      setLoadError(null);
      try {
        const qs = new URLSearchParams();
        if (searchKeyword.trim()) {
          qs.set("search", searchKeyword.trim());
        }
        if (targetStatus !== "ACTIVE") {
          qs.set("includeInactive", "true");
        }
        const query = qs.toString() ? `?${qs.toString()}` : "";
        const prodRes = await fetch(`/api/products${query}`, {
          signal: controller.signal,
        });

        if (prodRes.status === 401 || prodRes.status === 403) {
          router.push("/login");
          return;
        }

        const prodJson = await prodRes.json().catch(() => null);
        if (!prodRes.ok || !prodJson?.success) {
          setLoadError(
            prodJson?.message ??
              "Gagal memuat katalog produk dari server. Silakan coba lagi.",
          );
          return;
        }

        setProducts(prodJson.data ?? []);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          return;
        }
        setLoadError(
          "Gagal terhubung ke server saat memuat katalog produk. Silakan coba lagi.",
        );
      } finally {
        if (productsAbortRef.current === controller) {
          setLoadingProducts(false);
        }
      }
    },
    [router],
  );

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login");
        return;
      }

      const meJson = await meRes.json().catch(() => null);
      if (!meRes.ok || !meJson?.success) {
        setAuthError(
          meJson?.message ??
            "Terjadi gangguan server saat memuat sesi pengguna. Silakan coba lagi.",
        );
        return;
      }

      setAuth(meJson.data);
      await fetchProducts("");
    } catch {
      setAuthError(
        "Gagal terhubung ke server. Periksa koneksi jaringan Anda lalu coba lagi.",
      );
    } finally {
      setLoading(false);
    }
  }, [router, fetchProducts]);

  useEffect(() => {
    loadInitial();
    return () => {
      productsAbortRef.current?.abort();
    };
  }, [loadInitial]);

  const statusFilteredProducts = useMemo(() => {
    if (statusFilter === "ACTIVE") {
      return products.filter((p) => p.isActive);
    }
    if (statusFilter === "ARCHIVED") {
      return products.filter((p) => !p.isActive);
    }
    return products;
  }, [products, statusFilter]);

  const stats = useMemo(() => {
    let lowStock = 0;
    let weighable = 0;
    for (const p of statusFilteredProducts) {
      const qty = Number(p.stockBalance?.qtyOnHand ?? "0");
      if (qty <= Number(p.minStockAlert) || p.stockBalance?.hasShortage) {
        lowStock++;
      }
      if (p.isWeighable) weighable++;
    }
    return { total: statusFilteredProducts.length, lowStock, weighable };
  }, [statusFilteredProducts]);

  const filteredProducts = useMemo(() => {
    if (quickFilter === "LOW_STOCK") {
      return statusFilteredProducts.filter((p) => {
        const qty = Number(p.stockBalance?.qtyOnHand ?? "0");
        return qty <= Number(p.minStockAlert) || p.stockBalance?.hasShortage;
      });
    }
    if (quickFilter === "WEIGHABLE") {
      return statusFilteredProducts.filter((p) => p.isWeighable);
    }
    return statusFilteredProducts;
  }, [statusFilteredProducts, quickFilter]);

  function openCreateModal() {
    setEditingProduct(null);
    setProductModalError(null);
    setSku("");
    setBarcode("");
    setName("");
    setCategory("Sembako");
    setImageUrl("");
    setIsOnlineVisible(true);
    setBaseUnit("PCS");
    setIsWeighable(false);
    setCostPrice("0");
    setBaseSellPrice("0");
    setMinStockAlert("10");
    setInitialStockQty("0");
    setUnits([
      {
        unitName: "PCS",
        barcode: "",
        factorToBase: "1",
        sellPrice: "0",
        isBaseUnit: true,
        isDefaultSaleUnit: true,
      },
    ]);
    setPriceTiers([]);
    setShowProductModal(true);
  }

  function openEditModal(product: ProductCatalogItemDTO) {
    setEditingProduct(product);
    setProductModalError(null);
    setSku(product.sku);
    setBarcode(product.barcode ?? "");
    setName(product.name);
    setCategory(product.category);
    setImageUrl(product.imageUrl ?? "");
    setIsOnlineVisible(product.isOnlineVisible ?? true);
    setBaseUnit(product.baseUnit);
    setIsWeighable(product.isWeighable);
    setCostPrice(String(Number(product.costPrice)));
    setBaseSellPrice(String(Number(product.baseSellPrice)));
    setMinStockAlert(String(Number(product.minStockAlert)));
    setInitialStockQty("0");

    setUnits(
      product.units.map((u) => ({
        id: u.id,
        unitName: u.unitName,
        barcode: u.barcode ?? "",
        factorToBase: String(Number(u.factorToBase)),
        sellPrice: String(Number(u.sellPrice)),
        isBaseUnit: u.isBaseUnit,
        isDefaultSaleUnit: u.isDefaultSaleUnit,
      })),
    );

    const unitIdToName = new Map(product.units.map((u) => [u.id, u.unitName]));

    setPriceTiers(
      product.priceTiers.map((t) => ({
        unitName:
          (t.productUnitId ? unitIdToName.get(t.productUnitId) : null) ??
          product.baseUnit,
        minQty: String(Number(t.minQty)),
        maxQty: t.maxQty ? String(Number(t.maxQty)) : "",
        price: String(Number(t.price)),
        tierLabel: t.tierLabel ?? "",
        storeSpecific: Boolean(t.storeId),
      })),
    );

    setShowProductModal(true);
  }

  function addUnitRow() {
    setUnits((prev) => [
      ...prev,
      {
        unitName: "Dus",
        barcode: "",
        factorToBase: "40",
        sellPrice: "0",
        isBaseUnit: false,
        isDefaultSaleUnit: false,
      },
    ]);
  }

  function removeUnitRow(index: number) {
    const removedUnit = units[index];
    setUnits((prev) => prev.filter((_, idx) => idx !== index));
    if (removedUnit) {
      const removedKey = removedUnit.unitName.trim().toLowerCase();
      setPriceTiers((prev) =>
        prev.filter((t) => t.unitName.trim().toLowerCase() !== removedKey),
      );
    }
  }

  function addTierRow() {
    const defaultUnit = units[0]?.unitName || baseUnit;
    setPriceTiers((prev) => [
      ...prev,
      {
        unitName: defaultUnit,
        minQty: "5",
        maxQty: "",
        price: "0",
        tierLabel: "Grosir",
        storeSpecific: false,
      },
    ]);
  }

  function removeTierRow(index: number) {
    setPriceTiers((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleUploadImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingImage(true);
    setProductModalError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/uploads/product-image", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setProductModalError(json.message ?? "Gagal mengunggah foto produk.");
        return;
      }
      setImageUrl(json.data.url);
    } catch {
      setProductModalError("Gagal terhubung ke server saat mengunggah foto.");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingProduct(true);
    setProductModalError(null);
    setFeedback(null);

    try {
      const payload = {
        sku,
        barcode: barcode.trim() || null,
        name,
        category,
        imageUrl: imageUrl.trim() || null,
        isOnlineVisible,
        baseUnit,
        isWeighable,
        costPrice,
        baseSellPrice,
        minStockAlert,
        ...(editingProduct
          ? { expectedVersion: editingProduct.version }
          : { initialStockQty }),
        units: units.map((u) => ({
          ...(u.id ? { id: u.id } : {}),
          unitName: u.unitName,
          barcode: u.barcode.trim() || null,
          factorToBase: u.factorToBase,
          sellPrice: u.sellPrice,
          isBaseUnit: u.isBaseUnit,
          isDefaultSaleUnit: u.isDefaultSaleUnit,
        })),
        priceTiers: priceTiers.map((t) => ({
          unitName: t.unitName,
          minQty: t.minQty,
          maxQty: t.maxQty.trim() || null,
          price: t.price,
          tierLabel: t.tierLabel.trim() || null,
          storeSpecific: t.storeSpecific,
        })),
      };

      const url = editingProduct
        ? `/api/products/${editingProduct.id}`
        : "/api/products";
      const method = editingProduct ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setProductModalError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal menyimpan produk.",
        );
        return;
      }

      setShowProductModal(false);
      setFeedback({ type: "success", text: json.message });
      await fetchProducts(search);
    } catch {
      setProductModalError("Tidak dapat terhubung ke server.");
    } finally {
      setSavingProduct(false);
    }
  }

  function openAdjustModal(product: ProductCatalogItemDTO) {
    setAdjustProduct(product);
    setAdjustModalError(null);
    const baseU = product.units.find((u) => u.isBaseUnit) ?? product.units[0];
    setAdjustUnitId(baseU?.id ?? "");
    setAdjustType("PURCHASE_IN");
    setAdjustQty("1");
    setAdjustCost(String(Number(product.costPrice)));
    setAdjustUpdateCost(true);
    setAdjustNotes("");
  }

  async function handleSaveAdjustment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!adjustProduct) return;

    setSavingAdjust(true);
    setAdjustModalError(null);
    setFeedback(null);

    try {
      const res = await fetch("/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: adjustProduct.id,
          productUnitId: adjustUnitId || null,
          movementType: adjustType,
          qty: adjustQty,
          unitCost: adjustCost || null,
          updateProductCost:
            adjustType === "PURCHASE_IN" ? adjustUpdateCost : false,
          notes: adjustNotes || null,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setAdjustModalError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal mencatat mutasi stok.",
        );
        return;
      }

      setAdjustProduct(null);
      setFeedback({ type: "success", text: json.message });
      await fetchProducts(search);
    } catch {
      setAdjustModalError("Tidak dapat terhubung ke server.");
    } finally {
      setSavingAdjust(false);
    }
  }

  function openTransferModal(product: ProductCatalogItemDTO) {
    if (!auth) return;
    const otherStores = auth.availableStores.filter(
      (s) => s.id !== auth.store.id,
    );
    setTransferProduct(product);
    setTransferModalError(null);
    setTransferTargetStoreId(otherStores[0]?.id ?? "");
    const defaultU =
      product.units.find((u) => u.isDefaultSaleUnit) ??
      product.units.find((u) => u.isBaseUnit) ??
      product.units[0];
    setTransferUnitId(defaultU?.id ?? "");
    setTransferQty("1");
    setTransferNotes("");
  }

  async function handleSaveTransfer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!transferProduct) return;

    setSavingTransfer(true);
    setTransferModalError(null);
    setFeedback(null);

    try {
      const res = await fetch("/api/inventory/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: transferProduct.id,
          productUnitId: transferUnitId || null,
          targetStoreId: transferTargetStoreId,
          qty: transferQty,
          notes: transferNotes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setTransferModalError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal melakukan transfer stok.",
        );
        return;
      }

      setTransferProduct(null);
      setFeedback({ type: "success", text: json.message });
      await fetchProducts(search);
    } catch {
      setTransferModalError("Tidak dapat terhubung ke server.");
    } finally {
      setSavingTransfer(false);
    }
  }

  async function openLedgerModal(product: ProductCatalogItemDTO) {
    setLedgerProduct(product);
    setLoadingLedger(true);
    try {
      const res = await fetch(
        `/api/inventory/movements?productId=${encodeURIComponent(product.id)}&limit=50`,
      );
      const json = await res.json();
      setMovements(json.data ?? []);
    } finally {
      setLoadingLedger(false);
    }
  }

  async function handleExportCatalogExcel() {
    setFeedback(null);
    setExportingCatalog(true);
    try {
      const includeInactive = statusFilter !== "ACTIVE" ? "true" : "false";
      const res = await fetch(
        `/api/products/export?mode=catalog&includeInactive=${includeInactive}`,
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setFeedback({
          type: "error",
          text:
            errJson?.message ?? "Gagal mengekspor katalog produk ke Excel.",
        });
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename = filenameMatch?.[1] ?? "Katalog-Produk-GrosirPOS.xlsx";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setFeedback({
        type: "error",
        text: "Gagal terhubung ke server saat mengekspor Excel.",
      });
    } finally {
      setExportingCatalog(false);
    }
  }

  async function handleToggleProductStatus(product: ProductCatalogItemDTO) {
    const nextActive = !product.isActive;
    setTogglingStatusId(product.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/products/${product.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setFeedback({
          type: "error",
          text:
            json?.message ??
            (nextActive
              ? "Gagal mengaktifkan kembali produk."
              : "Gagal mengarsipkan produk."),
        });
        return;
      }
      setFeedback({
        type: "success",
        text:
          json.message ??
          (nextActive
            ? `Produk "${product.name}" diaktifkan kembali.`
            : `Produk "${product.name}" berhasil diarsipkan.`),
      });
      await fetchProducts(search, statusFilter);
    } catch {
      setFeedback({
        type: "error",
        text: "Tidak dapat terhubung ke server.",
      });
    } finally {
      setTogglingStatusId(null);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat katalog produk dan persediaan..." />;
  }

  if (!auth && authError) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex min-h-[70dvh] max-w-lg items-center justify-center px-4 py-12"
      >
        <div
          role="alert"
          className="w-full rounded-2xl border border-red-200 bg-white p-6 text-center shadow-2xs"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-3 text-base font-extrabold text-slate-900">
            Gagal Memuat Halaman Produk
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">{authError}</p>
          <button
            type="button"
            onClick={loadInitial}
            className="mt-5 min-h-11 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white transition hover:bg-emerald-800"
          >
            Coba Lagi
          </button>
        </div>
      </main>
    );
  }

  if (!auth) return null;

  const canManageCatalog =
    auth.role === "OWNER" ||
    auth.role === "ADMIN" ||
    auth.role === "STOCK_KEEPER";
  const showCostPrice = canViewCostPrice(auth.role);
  const otherStores = auth.availableStores.filter((s) => s.id !== auth.store.id);
  const canTransferStock = auth.canSwitchStore && otherStores.length > 0;

  const inputClass =
    "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 disabled:bg-slate-100 disabled:text-slate-700";

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-4 sm:py-6"
      >
        {/* Header Halaman Editorial */}
        <div className="ledger-divider flex flex-col gap-3 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="font-mono text-xs font-bold text-copper-ink">
              [{auth.store.code}] {auth.store.name}
            </div>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Katalog Produk &amp; Stok
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
              Kelola multi-satuan (Pcs/Renceng/Dus/Kg), harga grosir bertingkat,
              dan kartu stok cabang aktif.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingCatalog}
              onClick={() => void handleExportCatalogExcel()}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:bg-surface-muted disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {exportingCatalog ? "Mengekspor..." : "Ekspor Excel"}
              </span>
            </button>

            {canManageCatalog && (
              <>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:bg-surface-muted"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Impor Excel</span>
                </button>

                <Link
                  href="/inventory/opname"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-pine bg-pine-tint px-3.5 text-xs font-extrabold text-pine transition hover:bg-emerald-100"
                >
                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Stock Opname</span>
                </Link>

                <button
                  type="button"
                  onClick={openCreateModal}
                  className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] sm:min-h-12 sm:w-auto"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Produk Baru</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Kartu Ringkasan Katalog (Panel Aktif Deep Pine) */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setQuickFilter("ALL")}
            aria-pressed={quickFilter === "ALL"}
            className={`flex min-h-14 flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.99] sm:flex-row sm:items-center sm:p-4 ${
              quickFilter === "ALL"
                ? "border-pine bg-pine text-white shadow-xs"
                : "border-canvas-border bg-white text-ink hover:border-pine"
            }`}
          >
            <div className="min-w-0">
              <div
                className={`truncate text-xs font-bold ${
                  quickFilter === "ALL" ? "text-[#d8ede4]" : "text-ink-muted"
                }`}
              >
                Semua Produk
              </div>
              <div className="font-display mt-0.5 text-xl font-extrabold tabular-nums sm:mt-1 sm:text-2xl">
                {stats.total}
              </div>
            </div>
            <div
              className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex ${
                quickFilter === "ALL"
                  ? "bg-white/15 text-white"
                  : "bg-surface-muted text-pine"
              }`}
            >
              <Package className="h-5 w-5" aria-hidden="true" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter("LOW_STOCK")}
            aria-pressed={quickFilter === "LOW_STOCK"}
            className={`flex min-h-14 flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.99] sm:flex-row sm:items-center sm:p-4 ${
              quickFilter === "LOW_STOCK"
                ? "border-copper bg-copper text-white shadow-xs"
                : "border-canvas-border bg-white text-ink hover:border-copper"
            }`}
          >
            <div className="min-w-0">
              <div
                className={`truncate text-xs font-bold ${
                  quickFilter === "LOW_STOCK"
                    ? "text-[#fdf0e9]"
                    : "text-ink-muted"
                }`}
              >
                Stok Minim
              </div>
              <div
                className={`font-display mt-0.5 text-xl font-extrabold tabular-nums sm:mt-1 sm:text-2xl ${
                  quickFilter === "LOW_STOCK" ? "text-white" : "text-copper-ink"
                }`}
              >
                {stats.lowStock}
              </div>
            </div>
            <div
              className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex ${
                quickFilter === "LOW_STOCK"
                  ? "bg-white/15 text-white"
                  : "bg-copper-tint text-copper-ink"
              }`}
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter("WEIGHABLE")}
            aria-pressed={quickFilter === "WEIGHABLE"}
            className={`flex min-h-14 flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.99] sm:flex-row sm:items-center sm:p-4 ${
              quickFilter === "WEIGHABLE"
                ? "border-pine bg-pine text-white shadow-xs"
                : "border-canvas-border bg-white text-ink hover:border-pine"
            }`}
          >
            <div className="min-w-0">
              <div
                className={`truncate text-xs font-bold ${
                  quickFilter === "WEIGHABLE"
                    ? "text-[#d8ede4]"
                    : "text-ink-muted"
                }`}
              >
                Timbangan
              </div>
              <div className="font-display mt-0.5 text-xl font-extrabold tabular-nums sm:mt-1 sm:text-2xl">
                {stats.weighable}
              </div>
            </div>
            <div
              className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex ${
                quickFilter === "WEIGHABLE"
                  ? "bg-white/15 text-white"
                  : "bg-surface-muted text-pine"
              }`}
            >
              <Scale className="h-5 w-5" aria-hidden="true" />
            </div>
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl border p-3.5 text-sm font-semibold sm:p-4 ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Bar Pencarian & Filter Status Aktif / Arsip */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchProducts(search, statusFilter);
            }}
            className="flex flex-1 gap-2 sm:gap-3"
          >
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <label htmlFor="product-search-input" className="sr-only">
                Cari produk berdasarkan nama, SKU, barcode, atau kategori
              </label>
              <input
                id="product-search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama barang, SKU, barcode, atau kategori..."
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3.5 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 sm:min-h-12"
              />
            </div>
            <button
              type="submit"
              disabled={loadingProducts}
              className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 sm:min-h-12 sm:px-6"
            >
              {loadingProducts ? "Memuat..." : "Cari"}
            </button>
          </form>

          <div
            role="group"
            aria-label="Filter status arsip produk"
            className="inline-flex shrink-0 rounded-xl border border-slate-300 bg-white p-1"
          >
            {(
              [
                { id: "ACTIVE", label: "Aktif" },
                { id: "ARCHIVED", label: "Arsip" },
                { id: "ALL", label: "Semua" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={statusFilter === opt.id}
                onClick={() => {
                  setStatusFilter(opt.id);
                  void fetchProducts(search, opt.id);
                }}
                className={`min-h-9 rounded-lg px-3 text-xs font-bold transition ${
                  statusFilter === opt.id
                    ? "bg-pine text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {loadError && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                aria-hidden="true"
              />
              <div>
                <div className="font-bold">Gagal Memuat Katalog Produk</div>
                <p className="mt-0.5 text-xs text-red-800">{loadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchProducts(search)}
              disabled={loadingProducts}
              className="min-h-10 shrink-0 rounded-xl border border-red-300 bg-white px-4 text-xs font-bold text-red-800 transition hover:bg-red-100 disabled:opacity-50"
            >
              {loadingProducts ? "Memuat..." : "Coba Lagi"}
            </button>
          </div>
        )}

        {/* Daftar Produk: Kartu Responsif (HP 1 kolom, Tablet 2 kolom) & Tabel Penuh (Desktop lg+) */}
        {filteredProducts.length === 0 ? (
          loadError ? null : (
            <div className="rounded-2xl border border-canvas-border bg-white shadow-2xs">
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center sm:py-16">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <PackagePlus className="h-8 w-8" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900">
                  {products.length === 0
                    ? "Belum Ada Produk Terdaftar"
                    : "Tidak Ada Produk yang Cocok dengan Filter"}
                </h3>
                <p className="mt-1 max-w-md text-sm text-slate-600">
                  {products.length === 0
                    ? "Mulai tambahkan barang dagangan pertama Anda lengkap dengan satuan eceran, renceng, atau dus beserta harga grosirnya."
                    : "Coba ubah kata kunci pencarian atau pilih filter Semua."}
                </p>
                {canManageCatalog && products.length === 0 && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="mt-5 flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah Produk Pertama</span>
                  </button>
                )}
              </div>
            </div>
          )
        ) : (
          <>
            {/* Mode HP & Tablet (< lg): Kartu Vertikal 1 Kolom di HP, 2 Kolom di Tablet (tanpa geser kanan-kiri) */}
            <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
              {filteredProducts.map((p) => {
                const qtyOnHand = Number(p.stockBalance?.qtyOnHand ?? "0");
                const reservedQty = Number(p.stockBalance?.reservedQty ?? "0");
                const availableQty = Math.max(0, qtyOnHand - reservedQty);
                const minAlert = Number(p.minStockAlert);
                const isLowStock = availableQty <= minAlert;
                const isShortage =
                  p.stockBalance?.hasShortage || qtyOnHand < 0;

                return (
                  <article
                    key={p.id}
                    className="flex min-w-0 flex-col justify-between rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs"
                  >
                    <div className="space-y-3">
                      {/* Baris Atas: Thumbnail, Nama, Kategori, SKU & Badge Stok */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          {p.imageUrl ? (
                            <Image
                              src={p.imageUrl}
                              alt={p.name}
                              width={44}
                              height={44}
                              unoptimized
                              className="h-11 w-11 shrink-0 rounded-xl border border-canvas-border object-cover"
                            />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-canvas-border bg-surface-muted font-display text-sm font-extrabold text-pine">
                              {p.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <h2 className="text-sm font-extrabold leading-snug text-slate-900">
                              {p.name}
                            </h2>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                                {p.category}
                              </span>
                              <span className="font-mono text-[11px] font-bold text-slate-600">
                                {p.sku}
                              </span>
                              {p.isWeighable && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                                  <Scale className="h-3 w-3" />
                                  Timbangan
                                </span>
                              )}
                              {!p.isOnlineVisible && (
                                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                  Kasir saja
                                </span>
                              )}
                              {!p.isActive && (
                                <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">
                                  ARSIP
                                </span>
                              )}
                            </div>
                            {(showCostPrice || p.barcode) && (
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                                {showCostPrice && (
                                  <span>Modal: {formatRupiah(p.costPrice)}</span>
                                )}
                                {p.barcode && (
                                  <span className="truncate font-mono">
                                    BC: {p.barcode}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div
                            className={`rounded-xl px-2.5 py-1.5 text-xs font-extrabold tabular-nums ${
                              isShortage
                                ? "bg-red-50 text-red-700"
                                : isLowStock
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-emerald-50 text-emerald-800"
                            }`}
                          >
                            {qtyOnHand} {p.baseUnit}
                          </div>
                          {reservedQty > 0 && (
                            <div className="mt-1 text-[10px] font-bold text-blue-800">
                              Dipesan: {reservedQty} | Bebas: {availableQty}
                            </div>
                          )}
                          {isShortage && (
                            <div className="mt-1 text-[10px] font-extrabold text-red-700">
                              SHORTAGE
                            </div>
                          )}
                          {!isShortage && isLowStock && (
                            <div className="mt-1 text-[10px] font-bold text-amber-800">
                              Stok Minim
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Satuan & Harga Jual */}
                      <div className="rounded-xl border border-slate-200/80 bg-surface-muted/70 p-2.5">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                          Satuan &amp; Harga Jual
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {p.units.map((u) => (
                            <div
                              key={u.id}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                            >
                              <span className="font-bold text-slate-700">
                                {u.unitName}
                                {Number(u.factorToBase) > 1
                                  ? ` (x${Number(u.factorToBase)})`
                                  : ""}
                              </span>
                              <span className="font-extrabold tabular-nums text-emerald-800">
                                {formatRupiah(u.sellPrice)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {p.priceTiers.length > 0 && (
                          <div className="mt-2 border-t border-slate-200/80 pt-2">
                            <div className="text-[11px] font-bold uppercase tracking-wide text-amber-900">
                              Harga Grosir
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {p.priceTiers.map((t) => {
                                const uName =
                                  p.units.find(
                                    (u) => u.id === t.productUnitId,
                                  )?.unitName ?? p.baseUnit;
                                return (
                                  <span
                                    key={t.id}
                                    className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-900"
                                  >
                                    &ge; {Number(t.minQty)} {uName}:{" "}
                                    <strong className="tabular-nums">
                                      {formatRupiah(t.price)}
                                    </strong>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Tombol Aksi Mobile (target sentuh min 44px & renggang) */}
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                      {canManageCatalog && (
                        <button
                          type="button"
                          onClick={() => openAdjustModal(p)}
                          className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800 active:scale-[0.99]"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          <span>Mutasi Stok</span>
                        </button>
                      )}

                      {canManageCatalog && (
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 transition hover:bg-slate-100 active:scale-[0.99]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit Produk</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openLedgerModal(p)}
                        className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] ${
                          !canTransferStock && canManageCatalog
                            ? "col-span-2"
                            : !canManageCatalog && !canTransferStock
                              ? "col-span-2"
                              : ""
                        }`}
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>Kartu Stok</span>
                      </button>

                      {canTransferStock && (
                        <button
                          type="button"
                          onClick={() => openTransferModal(p)}
                          className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-900 transition hover:bg-blue-100 active:scale-[0.99]"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          <span>Transfer</span>
                        </button>
                      )}

                      {canManageCatalog && (
                        <button
                          type="button"
                          disabled={togglingStatusId === p.id}
                          onClick={() => void handleToggleProductStatus(p)}
                          className={`col-span-2 flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition disabled:opacity-50 ${
                            p.isActive
                              ? "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                              : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                          }`}
                        >
                          {p.isActive ? (
                            <>
                              <Archive className="h-3.5 w-3.5" />
                              <span>
                                {togglingStatusId === p.id
                                  ? "Mengarsipkan..."
                                  : "Arsipkan Produk"}
                              </span>
                            </>
                          ) : (
                            <>
                              <ArchiveRestore className="h-3.5 w-3.5" />
                              <span>
                                {togglingStatusId === p.id
                                  ? "Mengaktifkan..."
                                  : "Aktifkan Kembali"}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Mode Desktop (lg+): Tabel Penuh */}
            <div className="hidden overflow-x-auto rounded-2xl border border-canvas-border bg-white shadow-2xs lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-canvas-border bg-surface-muted text-xs font-bold text-ink">
                    <th className="px-4 py-3.5">SKU / Barcode</th>
                    <th className="px-4 py-3.5">Nama Barang</th>
                    <th className="px-4 py-3.5">Satuan &amp; Harga</th>
                    <th className="px-4 py-3.5">Grosir Tier</th>
                    <th className="px-4 py-3.5">Stok ({auth.store.code})</th>
                    <th className="px-4 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredProducts.map((p) => {
                    const qtyOnHand = Number(p.stockBalance?.qtyOnHand ?? "0");
                    const reservedQty = Number(
                      p.stockBalance?.reservedQty ?? "0",
                    );
                    const availableQty = Math.max(0, qtyOnHand - reservedQty);
                    const minAlert = Number(p.minStockAlert);
                    const isLowStock = availableQty <= minAlert;
                    const isShortage =
                      p.stockBalance?.hasShortage || qtyOnHand < 0;

                    return (
                      <tr key={p.id} className="transition hover:bg-slate-50/80">
                        <td className="px-4 py-4 align-top">
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {p.sku}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-slate-600">
                            {p.barcode || "-"}
                          </div>
                          {p.isWeighable && (
                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                              <Scale className="h-3 w-3" />
                              Timbangan
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-4 align-top">
                          <div className="flex items-start gap-3">
                            {p.imageUrl ? (
                              <Image
                                src={p.imageUrl}
                                alt={p.name}
                                width={44}
                                height={44}
                                unoptimized
                                className="h-11 w-11 shrink-0 rounded-xl border border-canvas-border object-cover"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-canvas-border bg-surface-muted font-display text-sm font-extrabold text-pine">
                                {p.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900">
                                {p.name}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                                  {p.category}
                                </span>
                                {showCostPrice && (
                                  <span>Modal: {formatRupiah(p.costPrice)}</span>
                                )}
                                {!p.isOnlineVisible && (
                                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                    Kasir saja
                                  </span>
                                )}
                                {!p.isActive && (
                                  <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">
                                    ARSIP
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-4 align-top">
                          <div className="space-y-1.5">
                            {p.units.map((u) => (
                              <div
                                key={u.id}
                                className="flex items-center gap-1.5 text-xs"
                              >
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-800">
                                  {u.unitName} (x{Number(u.factorToBase)})
                                </span>
                                <span className="font-bold tabular-nums text-slate-900">
                                  {formatRupiah(u.sellPrice)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>

                        <td className="px-4 py-4 align-top">
                          {p.priceTiers.length === 0 ? (
                            <span className="text-xs text-slate-500">-</span>
                          ) : (
                            <div className="space-y-1.5">
                              {p.priceTiers.map((t) => {
                                const uName =
                                  p.units.find(
                                    (u) => u.id === t.productUnitId,
                                  )?.unitName ?? p.baseUnit;
                                return (
                                  <div
                                    key={t.id}
                                    className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900"
                                  >
                                    &ge; {Number(t.minQty)} {uName}:{" "}
                                    <strong className="tabular-nums">
                                      {formatRupiah(t.price)}
                                    </strong>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-4 align-top">
                          <div
                            className={`text-sm font-extrabold tabular-nums ${
                              isShortage
                                ? "text-red-700"
                                : isLowStock
                                  ? "text-amber-800"
                                  : "text-emerald-800"
                            }`}
                          >
                            {qtyOnHand} {p.baseUnit}
                          </div>
                          {reservedQty > 0 && (
                            <div className="mt-1 text-[10px] font-bold text-blue-800">
                              Dipesan: {reservedQty} | Bebas: {availableQty}
                            </div>
                          )}
                          {isShortage && (
                            <span className="mt-1 inline-block rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
                              STOCK SHORTAGE
                            </span>
                          )}
                          {!isShortage && isLowStock && (
                            <span className="mt-1 inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                              Stok Menipis
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-4 text-right align-top">
                          <div className="flex flex-wrap justify-end gap-2">
                            {canManageCatalog && (
                              <button
                                type="button"
                                onClick={() => openAdjustModal(p)}
                                className="flex min-h-10 items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                <span>Stok</span>
                              </button>
                            )}

                            {canTransferStock && (
                              <button
                                type="button"
                                onClick={() => openTransferModal(p)}
                                title="Transfer stok ke cabang lain"
                                className="flex min-h-10 items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-900 transition hover:bg-blue-100"
                              >
                                <ArrowLeftRight className="h-3.5 w-3.5" />
                                <span>Transfer</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openLedgerModal(p)}
                              className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                            >
                              <History className="h-3.5 w-3.5" />
                              <span>Kartu</span>
                            </button>

                            {canManageCatalog && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={togglingStatusId === p.id}
                                  onClick={() =>
                                    void handleToggleProductStatus(p)
                                  }
                                  title={
                                    p.isActive
                                      ? "Arsipkan produk"
                                      : "Aktifkan kembali produk"
                                  }
                                  className={`flex min-h-10 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition disabled:opacity-50 ${
                                    p.isActive
                                      ? "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                                      : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                                  }`}
                                >
                                  {p.isActive ? (
                                    <>
                                      <Archive className="h-3.5 w-3.5" />
                                      <span>Arsip</span>
                                    </>
                                  ) : (
                                    <>
                                      <ArchiveRestore className="h-3.5 w-3.5" />
                                      <span>Aktifkan</span>
                                    </>
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {/* ===================================================================== */}
      {/* MODAL 1: TAMBAH / EDIT PRODUK MULTI-SATUAN & HARGA GROSIR             */}
      {/* ===================================================================== */}
      {showProductModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4"
        >
          <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white text-slate-900 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6 sm:py-4">
              <h2
                id="product-modal-title"
                className="text-base font-extrabold text-slate-900 sm:text-lg"
              >
                {editingProduct ? "Edit Produk" : "Tambah Produk Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="min-h-11 rounded-xl px-3.5 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                Tutup
              </button>
            </div>

            <form
              id="product-form"
              onSubmit={handleSaveProduct}
              className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
            >
              {productModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
                >
                  {productModalError}
                </div>
              )}

              <div className="text-xs font-extrabold text-pine">
                1. Identitas &amp; Satuan Dasar Barang
              </div>

              <div className="grid gap-3.5 sm:grid-cols-3 sm:gap-4">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    SKU *
                  </label>
                  <input
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value.toUpperCase())}
                    placeholder="MIE-IDM-01"
                    className={`${inputClass} font-bold uppercase`}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Barcode Utama
                  </label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="Scan / ketik barcode"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Kategori
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Sembako / Minuman"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-3 sm:gap-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Nama Barang *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Indomie Mi Goreng Spesial 85g"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Satuan Dasar *
                  </label>
                  <select
                    value={baseUnit}
                    onChange={(e) => {
                      const prevBase = baseUnit;
                      const nextBase = e.target.value;
                      setBaseUnit(nextBase);
                      setUnits((prev) =>
                        prev.map((u) =>
                          u.isBaseUnit ? { ...u, unitName: nextBase } : u,
                        ),
                      );
                      setPriceTiers((prev) =>
                        prev.map((t) =>
                          t.unitName.trim().toLowerCase() ===
                          prevBase.trim().toLowerCase()
                            ? { ...t, unitName: nextBase }
                            : t,
                        ),
                      );
                    }}
                    className={`${inputClass} font-bold`}
                  >
                    <option value="PCS">PCS</option>
                    <option value="KG">KG</option>
                    <option value="GRAM">GRAM</option>
                    <option value="ONS">ONS</option>
                    <option value="LITER">LITER</option>
                    <option value="PACK">PACK</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-dashed border-[#cfc5b0] pt-3 text-xs font-extrabold text-pine">
                2. Harga Modal, Eceran &amp; Stok Awal
              </div>

              <div className="grid grid-cols-2 items-end gap-3.5 sm:grid-cols-4 sm:gap-4">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Harga Modal (Rp)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Harga Eceran (Rp)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={baseSellPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBaseSellPrice(val);
                      setUnits((prev) =>
                        prev.map((u) =>
                          u.isBaseUnit ? { ...u, sellPrice: val } : u,
                        ),
                      );
                    }}
                    className={`${inputClass} font-bold`}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Alert Stok Minim
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={minStockAlert}
                    onChange={(e) => setMinStockAlert(e.target.value)}
                    className={inputClass}
                  />
                </div>

                {!editingProduct && (
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                      Stok Awal ({baseUnit})
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={initialStockQty}
                      onChange={(e) => setInitialStockQty(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-sm font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={isWeighable}
                  onChange={(e) => setIsWeighable(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                />
                <span>
                  Barang Timbangan / Curah (mendukung kuantitas desimal &amp;
                  input nominal rupiah)
                </span>
              </label>

              {/* Foto Produk & Tampilan Etalase Online (O2O) */}
              <div className="rounded-xl border border-canvas-border bg-[#faf7f2] p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-pine">
                    <Globe className="h-4 w-4 text-copper" aria-hidden="true" />
                    <span>Foto Produk &amp; Etalase Online (O2O)</span>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                    <input
                      type="checkbox"
                      checked={isOnlineVisible}
                      onChange={(e) => setIsOnlineVisible(e.target.checked)}
                      className="h-4 w-4 rounded border-canvas-border accent-pine"
                    />
                    <span>Tampilkan di Etalase Online</span>
                  </label>
                </div>

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                  {imageUrl ? (
                    <Image
                      src={imageUrl}
                      alt="Pratinjau foto produk"
                      width={72}
                      height={72}
                      unoptimized
                      className="h-18 w-18 shrink-0 rounded-xl border border-canvas-border bg-white object-cover"
                    />
                  ) : (
                    <div className="flex h-18 w-18 shrink-0 items-center justify-center rounded-xl border border-dashed border-canvas-border bg-white text-ink-muted">
                      <ImagePlus className="h-6 w-6" aria-hidden="true" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-pine px-3.5 text-xs font-bold text-white transition hover:bg-pine-deep">
                        <ImagePlus className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {uploadingImage
                            ? "Mengunggah..."
                            : "Unggah Foto (JPG/PNG/WEBP)"}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploadingImage}
                          onChange={handleUploadImage}
                          className="sr-only"
                        />
                      </label>
                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => setImageUrl("")}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Hapus Foto</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="Atau tempel URL foto produk (https://...) maks. 500 karakter"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              {/* Multi-Satuan */}
              <div className="rounded-xl border border-slate-200 bg-surface-muted p-3.5 sm:p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      3. Konversi Multi-Satuan (Opsional)
                    </h3>
                    <p className="text-xs text-slate-600">
                      Contoh: 1 Renceng = 10 {baseUnit}, 1 Dus = 40 {baseUnit}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addUnitRow}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 hover:bg-slate-100 sm:min-h-10 sm:w-auto"
                  >
                    + Tambah Satuan
                  </button>
                </div>

                <div className="mt-3 hidden grid-cols-12 gap-2 px-2.5 text-[11px] font-bold uppercase text-slate-600 sm:grid">
                  <div className="col-span-3">Nama Satuan</div>
                  <div className="col-span-3">Isi ({baseUnit})</div>
                  <div className="col-span-3">Harga Jual (Rp)</div>
                  <div className="col-span-2">Barcode Satuan</div>
                  <div className="col-span-1 text-right">Aksi</div>
                </div>

                <div className="mt-2 space-y-2.5 sm:mt-1.5">
                  {units.map((u, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-12 sm:p-2.5"
                    >
                      <div className="sm:col-span-3">
                        <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                          Nama Satuan
                        </span>
                        <input
                          type="text"
                          required
                          disabled={u.isBaseUnit}
                          value={u.unitName}
                          onChange={(e) => {
                            const prevName = u.unitName;
                            const nextName = e.target.value;
                            setUnits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, unitName: nextName }
                                  : row,
                              ),
                            );
                            setPriceTiers((prev) =>
                              prev.map((t) =>
                                t.unitName.trim().toLowerCase() ===
                                prevName.trim().toLowerCase()
                                  ? { ...t, unitName: nextName }
                                  : t,
                              ),
                            );
                          }}
                          placeholder="Dus"
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 placeholder:text-slate-500 disabled:bg-slate-100 disabled:text-slate-700"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                          Isi ({baseUnit})
                        </span>
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          required
                          disabled={u.isBaseUnit}
                          value={u.factorToBase}
                          onChange={(e) =>
                            setUnits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, factorToBase: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder={`Isi (${baseUnit})`}
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-500 disabled:bg-slate-100 disabled:text-slate-700"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                          Harga Jual (Rp)
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={u.sellPrice}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setUnits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, sellPrice: nextVal }
                                  : row,
                              ),
                            );
                            if (u.isBaseUnit) {
                              setBaseSellPrice(nextVal);
                            }
                          }}
                          placeholder="Harga Jual"
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 placeholder:text-slate-500"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                          Barcode Satuan
                        </span>
                        <input
                          type="text"
                          value={u.barcode}
                          onChange={(e) =>
                            setUnits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, barcode: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder="Barcode"
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-500"
                        />
                      </div>

                      <div className="col-span-2 text-right sm:col-span-1">
                        {!u.isBaseUnit && (
                          <button
                            type="button"
                            onClick={() => removeUnitRow(idx)}
                            className="min-h-10 rounded-lg px-2.5 text-xs font-bold text-red-700 hover:bg-red-50"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Harga Grosir Bertingkat */}
              <div className="rounded-xl border border-slate-200 bg-surface-muted p-3.5 sm:p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      4. Harga Grosir Bertingkat (Opsional)
                    </h3>
                    <p className="text-xs text-slate-600">
                      Diskon otomatis saat pembeli membeli minimal jumlah
                      tertentu.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addTierRow}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 hover:bg-slate-100 sm:min-h-10 sm:w-auto"
                  >
                    + Tambah Tier Harga
                  </button>
                </div>

                {priceTiers.length > 0 && (
                  <div className="mt-3 space-y-2.5">
                    {priceTiers.map((t, idx) => (
                      <div
                        key={idx}
                        className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 sm:p-2.5"
                      >
                        <div className="grid grid-cols-2 items-center gap-2 sm:grid-cols-12">
                          <div className="sm:col-span-3">
                            <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                              Satuan
                            </span>
                            <select
                              value={t.unitName}
                              onChange={(e) =>
                                setPriceTiers((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, unitName: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900"
                            >
                              {units.map((u, uIdx) => (
                                <option key={uIdx} value={u.unitName}>
                                  Satuan: {u.unitName}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-2">
                            <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                              Min Qty
                            </span>
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              required
                              value={t.minQty}
                              onChange={(e) =>
                                setPriceTiers((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, minQty: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              placeholder="Min Qty"
                              className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-500"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                              Max Qty (Opsional)
                            </span>
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={t.maxQty}
                              onChange={(e) =>
                                setPriceTiers((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, maxQty: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              placeholder="Max (opsional)"
                              className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-500"
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                              Harga Grosir (Rp)
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              required
                              value={t.price}
                              onChange={(e) =>
                                setPriceTiers((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, price: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              placeholder="Harga Grosir"
                              className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 placeholder:text-slate-500"
                            />
                          </div>

                          <div className="col-span-2 sm:col-span-2">
                            <span className="mb-1 block text-[11px] font-bold text-slate-600 sm:hidden">
                              Label Tier
                            </span>
                            <input
                              type="text"
                              value={t.tierLabel}
                              onChange={(e) =>
                                setPriceTiers((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, tierLabel: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                              placeholder="Label"
                              className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-500"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              checked={t.storeSpecific}
                              onChange={(e) =>
                                setPriceTiers((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          storeSpecific: e.target.checked,
                                        }
                                      : row,
                                  ),
                                )
                              }
                              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                            />
                            <span>
                              Khusus cabang ini ([{auth.store.code}])
                            </span>
                          </label>

                          <button
                            type="button"
                            onClick={() => removeTierRow(idx)}
                            className="min-h-9 rounded-lg px-2.5 text-xs font-bold text-red-700 hover:bg-red-50"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-surface-muted px-4 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:gap-3 sm:px-6 sm:py-4">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="min-h-11 rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-100 sm:min-h-12"
              >
                Batal
              </button>
              <button
                type="submit"
                form="product-form"
                disabled={savingProduct}
                className="min-h-11 rounded-xl bg-emerald-700 px-6 text-sm font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50 sm:min-h-12"
              >
                {savingProduct ? "Menyimpan..." : "Simpan Produk"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: PENYESUAIAN / MUTASI STOK                                    */}
      {/* ===================================================================== */}
      {adjustProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-slate-900 shadow-2xl sm:rounded-2xl sm:p-6">
            <h2
              id="adjust-modal-title"
              className="text-base font-extrabold text-slate-900 sm:text-lg"
            >
              Mutasi Stok: {adjustProduct.name}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Stok fisik di {auth.store.name}:{" "}
              <strong>
                {Number(adjustProduct.stockBalance?.qtyOnHand ?? "0")}{" "}
                {adjustProduct.baseUnit}
              </strong>
              {Number(adjustProduct.stockBalance?.reservedQty ?? "0") > 0 && (
                <span className="ml-1.5 text-blue-800">
                  (Dipesan online:{" "}
                  <strong>
                    {Number(adjustProduct.stockBalance?.reservedQty ?? "0")}
                  </strong>
                  , Bebas:{" "}
                  <strong>
                    {Math.max(
                      0,
                      Number(adjustProduct.stockBalance?.qtyOnHand ?? "0") -
                        Number(adjustProduct.stockBalance?.reservedQty ?? "0"),
                    )}
                  </strong>
                  )
                </span>
              )}
            </p>

            <form onSubmit={handleSaveAdjustment} className="mt-4 space-y-4">
              {adjustModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
                >
                  {adjustModalError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  Jenis Mutasi
                </label>
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value)}
                  className={`${inputClass} font-bold`}
                >
                  <option value="PURCHASE_IN">
                    (+) Barang Masuk Supplier (PURCHASE_IN)
                  </option>
                  <option value="OPENING_STOCK">
                    (+) Stok Awal (OPENING_STOCK)
                  </option>
                  <option value="ADJUSTMENT_IN">
                    (+) Penyesuaian Tambah / Opname Lebih (ADJUSTMENT_IN)
                  </option>
                  <option value="ADJUSTMENT_OUT">
                    (-) Penyesuaian Kurang / Opname Selisih (ADJUSTMENT_OUT)
                  </option>
                  <option value="DAMAGE">
                    (-) Barang Rusak / Kadaluarsa (DAMAGE)
                  </option>
                </select>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-4">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Satuan Input
                  </label>
                  <select
                    value={adjustUnitId}
                    onChange={(e) => setAdjustUnitId(e.target.value)}
                    className={`${inputClass} font-bold`}
                  >
                    {adjustProduct.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.unitName} (1 = {Number(u.factorToBase)}{" "}
                        {adjustProduct.baseUnit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Jumlah
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    className={`${inputClass} font-bold`}
                  />
                </div>
              </div>

              {showCostPrice && (
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Harga Modal per {adjustProduct.baseUnit} (Opsional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={adjustCost}
                    onChange={(e) => setAdjustCost(e.target.value)}
                    className={inputClass}
                  />
                  {adjustType === "PURCHASE_IN" && (
                    <div className="mt-2 space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-emerald-900">
                        <input
                          type="checkbox"
                          checked={adjustUpdateCost}
                          onChange={(e) =>
                            setAdjustUpdateCost(e.target.checked)
                          }
                          className="h-4 w-4 rounded border-emerald-400 text-emerald-700"
                        />
                        <span>
                          Perbarui HPP produk otomatis (Moving Average)
                        </span>
                      </label>
                      {adjustUpdateCost &&
                        adjustCost !== "" &&
                        !Number.isNaN(Number(adjustCost)) &&
                        Number(adjustCost) >= 0 &&
                        !Number.isNaN(Number(adjustQty)) &&
                        Number(adjustQty) > 0 && (
                          <div className="space-y-1 text-[11px] text-emerald-900">
                            <div>
                              Estimasi HPP baru:{" "}
                              <strong>
                                {formatRupiah(
                                  calculateMovingAverageCost({
                                    currentTotalQtyBase:
                                      adjustProduct.stockBalance?.qtyOnHand ??
                                      "0",
                                    currentCostPrice: adjustProduct.costPrice,
                                    incomingQtyBase:
                                      Number(adjustQty) *
                                      Number(
                                        adjustProduct.units.find(
                                          (u) => u.id === adjustUnitId,
                                        )?.factorToBase ?? "1",
                                      ),
                                    incomingUnitCostBase: adjustCost,
                                  }).toFixed(2),
                                )}
                                /{adjustProduct.baseUnit}
                              </strong>{" "}
                              (sebelumnya {formatRupiah(adjustProduct.costPrice)})
                            </div>
                            <p className="text-[11px] leading-snug text-emerald-800/90">
                              Catatan: jika toko memiliki lebih dari satu cabang,
                              server menghitung HPP Moving Average dengan bobot
                              total stok positif di seluruh cabang.
                            </p>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  Catatan / No. Faktur
                </label>
                <input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="Contoh: Kulakan Agen Sembako Jaya"
                  className={inputClass}
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
                <button
                  type="button"
                  onClick={() => setAdjustProduct(null)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 sm:min-h-12"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAdjust}
                  className="min-h-11 rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 sm:min-h-12"
                >
                  {savingAdjust ? "Menyimpan..." : "Simpan Mutasi Stok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: KARTU STOK (APPEND-ONLY STOCK LEDGER)                        */}
      {/* ===================================================================== */}
      {ledgerProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ledger-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4"
        >
          <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl bg-white text-slate-900 shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <h2
                  id="ledger-modal-title"
                  className="text-base font-extrabold text-slate-900 sm:text-lg"
                >
                  Kartu Stok: {ledgerProduct.name}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Riwayat permanen pergerakan stok ({ledgerProduct.baseUnit})
                  pada cabang {auth.store.name} (WIB)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLedgerProduct(null)}
                className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Tutup
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
              {loadingLedger ? (
                <div className="py-10 text-center text-sm text-slate-600">
                  Memuat histori kartu stok...
                </div>
              ) : movements.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-600">
                  Belum ada mutasi stok tercatat pada cabang ini.
                </div>
              ) : (
                <>
                  {/* Mode HP (< md): Kartu Riwayat Mutasi Tanpa Geser Samping */}
                  <div className="space-y-2.5 md:hidden">
                    {movements.map((m) => {
                      const deltaNum = Number(m.qtyDeltaBase);
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl border border-slate-200 bg-surface-muted/60 p-3 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900">
                                {m.movementType}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-600">
                                {m.occurredAtJakarta}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-extrabold tabular-nums ${
                                deltaNum >= 0
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {deltaNum >= 0 ? `+${deltaNum}` : deltaNum}{" "}
                              {ledgerProduct.baseUnit}
                            </span>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-white px-2.5 py-2 text-[11px]">
                            <div>
                              <span className="text-slate-600">Stok Awal:</span>{" "}
                              <strong className="tabular-nums text-slate-900">
                                {m.qtyBeforeBase !== null
                                  ? Number(m.qtyBeforeBase)
                                  : "-"}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-600">
                                Stok Akhir:
                              </span>{" "}
                              <strong className="tabular-nums text-slate-900">
                                {m.qtyAfterBase !== null
                                  ? Number(m.qtyAfterBase)
                                  : "-"}
                              </strong>
                            </div>
                          </div>
                          {(m.actorName || m.notes) && (
                            <div className="mt-2 space-y-0.5 text-[11px] text-slate-600">
                              {m.actorName && (
                                <div>
                                  Petugas:{" "}
                                  <span className="font-semibold text-slate-800">
                                    {m.actorName}
                                  </span>
                                </div>
                              )}
                              {m.notes && <div>Catatan: {m.notes}</div>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Mode Tablet/Desktop (md+): Tabel Kartu Stok */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-surface-muted font-bold uppercase text-slate-700">
                          <th className="px-3 py-2.5">Waktu (WIB)</th>
                          <th className="px-3 py-2.5">Tipe</th>
                          <th className="px-3 py-2.5 text-right">Awal</th>
                          <th className="px-3 py-2.5 text-right">Mutasi</th>
                          <th className="px-3 py-2.5 text-right">Akhir</th>
                          <th className="px-3 py-2.5">Petugas</th>
                          <th className="px-3 py-2.5">Keterangan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {movements.map((m) => {
                          const deltaNum = Number(m.qtyDeltaBase);
                          return (
                            <tr key={m.id}>
                              <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                                {m.occurredAtJakarta}
                              </td>
                              <td className="px-3 py-2.5 font-bold text-slate-900">
                                {m.movementType}
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                                {m.qtyBeforeBase !== null
                                  ? Number(m.qtyBeforeBase)
                                  : "-"}
                              </td>
                              <td
                                className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                                  deltaNum >= 0
                                    ? "text-emerald-800"
                                    : "text-red-700"
                                }`}
                              >
                                {deltaNum >= 0 ? `+${deltaNum}` : deltaNum}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-900">
                                {m.qtyAfterBase !== null
                                  ? Number(m.qtyAfterBase)
                                  : "-"}
                              </td>
                              <td className="px-3 py-2.5 text-slate-700">
                                {m.actorName ?? "-"}
                              </td>
                              <td className="px-3 py-2.5 text-slate-600">
                                {m.notes ?? "-"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: TRANSFER STOK ANTAR CABANG                                   */}
      {/* ===================================================================== */}
      {transferProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="transfer-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-slate-900 shadow-2xl sm:rounded-2xl sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800">
                <ArrowLeftRight className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="transfer-modal-title"
                  className="text-base font-extrabold text-slate-900 sm:text-lg"
                >
                  Transfer Stok: {transferProduct.name}
                </h2>
                <p className="text-xs text-slate-600">
                  Cabang Asal:{" "}
                  <strong>
                    [{auth.store.code}] {auth.store.name}
                  </strong>{" "}
                  (Fisik:{" "}
                  <strong>
                    {Number(transferProduct.stockBalance?.qtyOnHand ?? "0")}{" "}
                    {transferProduct.baseUnit}
                  </strong>
                  {Number(transferProduct.stockBalance?.reservedQty ?? "0") >
                    0 && (
                    <>
                      , Dipesan online:{" "}
                      <strong>
                        {Number(
                          transferProduct.stockBalance?.reservedQty ?? "0",
                        )}
                      </strong>
                      , Bebas:{" "}
                      <strong className="text-blue-800">
                        {Math.max(
                          0,
                          Number(
                            transferProduct.stockBalance?.qtyOnHand ?? "0",
                          ) -
                            Number(
                              transferProduct.stockBalance?.reservedQty ?? "0",
                            ),
                        )}
                      </strong>
                    </>
                  )}
                  )
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveTransfer} className="mt-4 space-y-4">
              {transferModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
                >
                  {transferModalError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  Cabang Tujuan *
                </label>
                <select
                  required
                  value={transferTargetStoreId}
                  onChange={(e) => setTransferTargetStoreId(e.target.value)}
                  className={`${inputClass} font-bold`}
                >
                  {otherStores.map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.code}] {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-4">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Satuan Transfer
                  </label>
                  <select
                    value={transferUnitId}
                    onChange={(e) => setTransferUnitId(e.target.value)}
                    className={`${inputClass} font-bold`}
                  >
                    {transferProduct.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.unitName} (1 = {Number(u.factorToBase)}{" "}
                        {transferProduct.baseUnit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                    Jumlah *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={transferQty}
                    onChange={(e) => setTransferQty(e.target.value)}
                    className={`${inputClass} font-bold`}
                  />
                </div>
              </div>

              {!Number.isNaN(Number(transferQty)) && Number(transferQty) > 0 && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-900">
                  Total yang dipindahkan:{" "}
                  <strong>
                    {(
                      Number(transferQty) *
                      Number(
                        transferProduct.units.find(
                          (u) => u.id === transferUnitId,
                        )?.factorToBase ?? "1",
                      )
                    ).toLocaleString("id-ID")}{" "}
                    {transferProduct.baseUnit}
                  </strong>{" "}
                  (otomatis mengurangi stok [{auth.store.code}] &amp; menambah
                  stok cabang tujuan secara atomik).
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-700">
                  Catatan / No. Surat Jalan (Opsional)
                </label>
                <input
                  type="text"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="Contoh: Kiriman restock mingguan SJ-001"
                  className={inputClass}
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
                <button
                  type="button"
                  onClick={() => setTransferProduct(null)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 sm:min-h-12"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingTransfer || !transferTargetStoreId}
                  className="min-h-11 rounded-xl bg-blue-700 px-5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50 sm:min-h-12"
                >
                  {savingTransfer ? "Memproses..." : "Kirim Transfer Stok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showImportModal && (
        <ProductExcelImportModal
          onClose={() => setShowImportModal(false)}
          onImported={(msg) => {
            setShowImportModal(false);
            setFeedback({ type: "success", text: msg });
            void fetchProducts(search, statusFilter);
          }}
        />
      )}
    </WorkspaceShell>
  );
}
