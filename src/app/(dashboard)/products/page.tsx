"use client";

import {
  AlertTriangle,
  ArrowLeftRight,
  History,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { calculateMovingAverageCost } from "@/features/inventory/costing";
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
  const [quickFilter, setQuickFilter] = useState<
    "ALL" | "LOW_STOCK" | "WEIGHABLE"
  >("ALL");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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

  const fetchAll = useCallback(
    async (searchKeyword = "") => {
      setLoading(true);
      try {
        const query = searchKeyword
          ? `?search=${encodeURIComponent(searchKeyword)}`
          : "";
        const [meRes, prodRes] = await Promise.all([
          fetch("/api/auth/me"),
          fetch(`/api/products${query}`),
        ]);

        if (!meRes.ok) {
          router.push("/login");
          return;
        }

        const meJson = await meRes.json();
        const prodJson = await prodRes.json();

        setAuth(meJson.data);
        setProducts(prodJson.data ?? []);
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const stats = useMemo(() => {
    let lowStock = 0;
    let weighable = 0;
    for (const p of products) {
      const qty = Number(p.stockBalance?.qtyOnHand ?? "0");
      if (qty <= Number(p.minStockAlert) || p.stockBalance?.hasShortage) {
        lowStock++;
      }
      if (p.isWeighable) weighable++;
    }
    return { total: products.length, lowStock, weighable };
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (quickFilter === "LOW_STOCK") {
      return products.filter((p) => {
        const qty = Number(p.stockBalance?.qtyOnHand ?? "0");
        return qty <= Number(p.minStockAlert) || p.stockBalance?.hasShortage;
      });
    }
    if (quickFilter === "WEIGHABLE") {
      return products.filter((p) => p.isWeighable);
    }
    return products;
  }, [products, quickFilter]);

  function openCreateModal() {
    setEditingProduct(null);
    setProductModalError(null);
    setSku("");
    setBarcode("");
    setName("");
    setCategory("Sembako");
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
      },
    ]);
  }

  function removeTierRow(index: number) {
    setPriceTiers((prev) => prev.filter((_, idx) => idx !== index));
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
        baseUnit,
        isWeighable,
        costPrice,
        baseSellPrice,
        minStockAlert,
        ...(editingProduct ? {} : { initialStockQty }),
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
      await fetchAll(search);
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
      await fetchAll(search);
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
      await fetchAll(search);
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

  if (loading && !auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-slate-700">
        Memuat katalog produk dan persediaan...
      </div>
    );
  }

  if (!auth) return null;

  const canManageCatalog =
    auth.role === "OWNER" ||
    auth.role === "ADMIN" ||
    auth.role === "STOCK_KEEPER";
  const otherStores = auth.availableStores.filter((s) => s.id !== auth.store.id);
  const canTransferStock = auth.canSwitchStore && otherStores.length > 0;

  const inputClass =
    "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-700";

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-6 px-4 py-6"
      >
        {/* Header Halaman */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Katalog Produk &amp; Stok — [{auth.store.code}] {auth.store.name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Kelola multi-satuan (Pcs/Renceng/Dus/Kg), harga grosir bertingkat,
              dan kartu stok cabang aktif.
            </p>
          </div>

          {canManageCatalog && (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Produk Baru</span>
            </button>
          )}
        </div>

        {/* Kartu Ringkasan Katalog */}
        <div className="grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setQuickFilter("ALL")}
            className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
              quickFilter === "ALL"
                ? "border-emerald-500 bg-emerald-50/60 shadow-2xs"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div>
              <div className="text-xs font-bold uppercase text-slate-500">
                Semua Produk
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">
                {stats.total}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Package className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter("LOW_STOCK")}
            className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
              quickFilter === "LOW_STOCK"
                ? "border-amber-500 bg-amber-50/60 shadow-2xs"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div>
              <div className="text-xs font-bold uppercase text-slate-500">
                Stok Menipis / Minus
              </div>
              <div className="mt-1 text-2xl font-extrabold text-amber-700">
                {stats.lowStock}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter("WEIGHABLE")}
            className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
              quickFilter === "WEIGHABLE"
                ? "border-purple-500 bg-purple-50/60 shadow-2xs"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div>
              <div className="text-xs font-bold uppercase text-slate-500">
                Barang Timbangan
              </div>
              <div className="mt-1 text-2xl font-extrabold text-purple-700">
                {stats.weighable}
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
              <Scale className="h-5 w-5" />
            </div>
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border p-4 text-sm font-semibold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Bar Pencarian */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchAll(search);
          }}
          className="flex gap-3"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang, SKU, barcode produk/dus, atau kategori..."
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pr-4 pl-11 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="min-h-12 rounded-xl border border-slate-300 bg-white px-6 text-sm font-bold text-slate-800 transition hover:bg-slate-100"
          >
            Cari
          </button>
        </form>

        {/* Tabel Produk atau Empty State Visual */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
          {filteredProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <PackagePlus className="h-8 w-8" />
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900">
                {products.length === 0
                  ? "Belum Ada Produk Terdaftar"
                  : "Tidak Ada Produk yang Cocok dengan Filter"}
              </h3>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                {products.length === 0
                  ? "Mulai tambahkan barang dagangan pertama Anda lengkap dengan satuan eceran, renceng, atau dus beserta harga grosirnya."
                  : "Coba ubah kata kunci pencarian atau pilih tab Semua Produk."}
              </p>
              {canManageCatalog && products.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="mt-5 flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Produk Pertama</span>
                </button>
              )}
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold uppercase tracking-wider text-slate-600">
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
                  const minAlert = Number(p.minStockAlert);
                  const isLowStock = qtyOnHand <= minAlert;
                  const isShortage =
                    p.stockBalance?.hasShortage || qtyOnHand < 0;

                  return (
                    <tr key={p.id} className="transition hover:bg-slate-50/80">
                      <td className="px-4 py-4 align-top">
                        <div className="font-mono text-xs font-bold text-slate-900">
                          {p.sku}
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-slate-500">
                          {p.barcode || "-"}
                        </div>
                        {p.isWeighable && (
                          <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-700">
                            <Scale className="h-3 w-3" />
                            Timbangan
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            {p.category}
                          </span>
                          <span>Modal: {formatRupiah(p.costPrice)}</span>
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
                              <span className="font-bold text-slate-900">
                                {formatRupiah(u.sellPrice)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top">
                        {p.priceTiers.length === 0 ? (
                          <span className="text-xs text-slate-400">-</span>
                        ) : (
                          <div className="space-y-1.5">
                            {p.priceTiers.map((t) => {
                              const uName =
                                p.units.find((u) => u.id === t.productUnitId)
                                  ?.unitName ?? p.baseUnit;
                              return (
                                <div
                                  key={t.id}
                                  className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900"
                                >
                                  &ge; {Number(t.minQty)} {uName}:{" "}
                                  <strong>{formatRupiah(t.price)}</strong>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <div
                          className={`text-sm font-extrabold ${
                            isShortage
                              ? "text-red-600"
                              : isLowStock
                                ? "text-amber-600"
                                : "text-emerald-700"
                          }`}
                        >
                          {qtyOnHand} {p.baseUnit}
                        </div>
                        {isShortage && (
                          <span className="mt-1 inline-block rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                            STOCK SHORTAGE
                          </span>
                        )}
                        {!isShortage && isLowStock && (
                          <span className="mt-1 inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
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
                              className="flex min-h-10 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-700"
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
                              className="flex min-h-10 items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800 transition hover:bg-blue-100"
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
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>

      {/* ===================================================================== */}
      {/* MODAL 1: TAMBAH / EDIT PRODUK MULTI-SATUAN & HARGA GROSIR             */}
      {/* ===================================================================== */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <h2 className="text-lg font-extrabold text-slate-900">
                {editingProduct ? "Edit Produk" : "Tambah Produk Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="min-h-10 rounded-xl px-3 text-sm font-bold text-slate-600 hover:bg-slate-100"
              >
                Tutup
              </button>
            </div>

            <form
              id="product-form"
              onSubmit={handleSaveProduct}
              className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
            >
              {productModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700"
                >
                  {productModalError}
                </div>
              )}

              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                1. Identitas &amp; Satuan Dasar Barang
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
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

              <div className="grid gap-4 sm:grid-cols-3">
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

              <div className="border-t border-slate-100 pt-3 text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                2. Harga Modal, Eceran &amp; Stok Awal
              </div>

              <div className="grid items-end gap-4 sm:grid-cols-4">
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

              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={isWeighable}
                  onChange={(e) => setIsWeighable(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
                Barang Timbangan / Curah (mendukung kuantitas desimal &amp;
                input nominal rupiah)
              </label>

              {/* Multi-Satuan */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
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
                    className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 hover:bg-slate-100"
                  >
                    + Tambah Satuan
                  </button>
                </div>

                <div className="mt-3 hidden grid-cols-12 gap-2 px-2.5 text-[11px] font-bold uppercase text-slate-500 sm:grid">
                  <div className="col-span-3">Nama Satuan</div>
                  <div className="col-span-3">Isi ({baseUnit})</div>
                  <div className="col-span-3">Harga Jual (Rp)</div>
                  <div className="col-span-2">Barcode Satuan</div>
                  <div className="col-span-1 text-right">Aksi</div>
                </div>

                <div className="mt-1.5 space-y-2.5">
                  {units.map((u, idx) => (
                    <div
                      key={idx}
                      className="grid items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-3">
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
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-700"
                        />
                      </div>

                      <div className="sm:col-span-3">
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
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-700"
                        />
                      </div>

                      <div className="sm:col-span-3">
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
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 placeholder:text-slate-400"
                        />
                      </div>

                      <div className="sm:col-span-2">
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
                          className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400"
                        />
                      </div>

                      <div className="text-right sm:col-span-1">
                        {!u.isBaseUnit && (
                          <button
                            type="button"
                            onClick={() => removeUnitRow(idx)}
                            className="min-h-10 rounded-lg px-2 text-xs font-bold text-red-600 hover:bg-red-50"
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
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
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
                    className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 hover:bg-slate-100"
                  >
                    + Tambah Tier Harga
                  </button>
                </div>

                {priceTiers.length > 0 && (
                  <div className="mt-3 space-y-2.5">
                    {priceTiers.map((t, idx) => (
                      <div
                        key={idx}
                        className="grid items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-3">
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
                            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400"
                          />
                        </div>

                        <div className="sm:col-span-3">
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
                            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 placeholder:text-slate-400"
                          />
                        </div>

                        <div className="sm:col-span-3">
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
                            placeholder="Label (Partai 5 Dus)"
                            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400"
                          />
                        </div>

                        <div className="text-right sm:col-span-1">
                          <button
                            type="button"
                            onClick={() => removeTierRow(idx)}
                            className="min-h-10 rounded-lg px-2 text-xs font-bold text-red-600 hover:bg-red-50"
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

            <div className="flex justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                form="product-form"
                disabled={savingProduct}
                className="min-h-12 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
            <h2 className="text-lg font-extrabold text-slate-900">
              Mutasi Stok — {adjustProduct.name}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Stok saat ini di {auth.store.name}:{" "}
              <strong>
                {Number(adjustProduct.stockBalance?.qtyOnHand ?? "0")}{" "}
                {adjustProduct.baseUnit}
              </strong>
            </p>

            <form onSubmit={handleSaveAdjustment} className="mt-4 space-y-4">
              {adjustModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700"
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

              <div className="grid gap-4 sm:grid-cols-2">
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
                        onChange={(e) => setAdjustUpdateCost(e.target.checked)}
                        className="h-4 w-4 rounded border-emerald-400 text-emerald-600"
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
                        <div className="text-[11px] text-emerald-800">
                          Estimasi HPP baru:{" "}
                          <strong>
                            {formatRupiah(
                              calculateMovingAverageCost({
                                currentTotalQtyBase:
                                  adjustProduct.stockBalance?.qtyOnHand ?? "0",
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
                      )}
                  </div>
                )}
              </div>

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

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustProduct(null)}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAdjust}
                  className="min-h-12 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Kartu Stok — {ledgerProduct.name}
                </h2>
                <p className="text-xs text-slate-600">
                  Riwayat permanen pergerakan stok ({ledgerProduct.baseUnit})
                  pada cabang {auth.store.name} (Zona Waktu WIB)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLedgerProduct(null)}
                className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Tutup
              </button>
            </div>

            {loadingLedger ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Memuat histori kartu stok...
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-600">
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
                    {movements.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-3 py-8 text-center text-slate-500"
                        >
                          Belum ada mutasi stok tercatat pada cabang ini.
                        </td>
                      </tr>
                    ) : (
                      movements.map((m) => {
                        const deltaNum = Number(m.qtyDeltaBase);
                        return (
                          <tr key={m.id}>
                            <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                              {m.occurredAtJakarta}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-slate-900">
                              {m.movementType}
                            </td>
                            <td className="px-3 py-2.5 text-right text-slate-600">
                              {m.qtyBeforeBase !== null
                                ? Number(m.qtyBeforeBase)
                                : "-"}
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-bold ${
                                deltaNum >= 0
                                  ? "text-emerald-700"
                                  : "text-red-600"
                              }`}
                            >
                              {deltaNum >= 0 ? `+${deltaNum}` : deltaNum}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-slate-900">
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
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: TRANSFER STOK ANTAR CABANG                                   */}
      {/* ===================================================================== */}
      {transferProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <ArrowLeftRight className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Transfer Stok — {transferProduct.name}
                </h2>
                <p className="text-xs text-slate-600">
                  Cabang Asal:{" "}
                  <strong>
                    [{auth.store.code}] {auth.store.name}
                  </strong>{" "}
                  (Stok:{" "}
                  <strong>
                    {Number(transferProduct.stockBalance?.qtyOnHand ?? "0")}{" "}
                    {transferProduct.baseUnit}
                  </strong>
                  )
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveTransfer} className="mt-4 space-y-4">
              {transferModalError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700"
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

              <div className="grid gap-4 sm:grid-cols-2">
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

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferProduct(null)}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingTransfer || !transferTargetStoreId}
                  className="min-h-12 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingTransfer ? "Memproses..." : "Kirim Transfer Stok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
