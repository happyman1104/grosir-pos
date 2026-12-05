"use client";

import Decimal from "decimal.js";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Package,
  Plus,
  Search,
  Trash2,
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
import {
  calculateOpnameLineVariance,
  summarizeOpnameItems,
} from "@/features/inventory/opname";
import type { VerifiedAuthContext } from "@/types/auth";
import type { StockOpnameStatus } from "@/types/enums";
import type {
  ProductCatalogItemDTO,
  StockOpnameDTO,
} from "@/types/inventory";

interface DraftLine {
  productId: string;
  sku: string;
  name: string;
  category: string;
  baseUnit: string;
  isWeighable: boolean;
  systemQtyBase: string;
  unitCost: string;
  countedQtyBase: string;
  notes: string;
}

function formatRupiah(value: string | number | Decimal): string {
  const num = Number(value.toString());
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatQty(value: string | number | Decimal): string {
  const num = Number(value.toString());
  if (Number.isNaN(num)) return "0";
  return Number.isInteger(num)
    ? String(num)
    : num.toFixed(3).replace(/\.?0+$/, "");
}

const STATUS_BADGE: Record<
  StockOpnameStatus,
  { label: string; className: string }
> = {
  DRAFT: {
    label: "DRAFT",
    className: "bg-amber-100 text-amber-900",
  },
  COMPLETED: {
    label: "SELESAI",
    className: "bg-emerald-100 text-emerald-900",
  },
  CANCELLED: {
    label: "DIBATALKAN",
    className: "bg-slate-200 text-slate-700",
  },
};

export default function StockOpnamePage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [opnames, setOpnames] = useState<StockOpnameDTO[]>([]);
  const [products, setProducts] = useState<ProductCatalogItemDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | StockOpnameStatus
  >("ALL");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Mode editor / detail
  const [editorMode, setEditorMode] = useState<
    "LIST" | "NEW" | "EDIT_DRAFT" | "VIEW"
  >("LIST");
  const [activeOpname, setActiveOpname] = useState<StockOpnameDTO | null>(null);
  const [draftNotes, setDraftNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login");
        return;
      }
      const meJson = await meRes.json().catch(() => null);
      if (!meRes.ok || !meJson?.success) {
        setLoadError(
          meJson?.message ?? "Gagal memuat sesi pengguna. Silakan muat ulang.",
        );
        return;
      }
      const verified = meJson.data as VerifiedAuthContext;
      setAuth(verified);

      if (verified.role === "CASHIER") {
        return;
      }

      const [opnamesRes, productsRes] = await Promise.all([
        fetch("/api/inventory/opnames"),
        fetch("/api/products?limit=500"),
      ]);
      const [opnamesJson, productsJson] = await Promise.all([
        opnamesRes.json().catch(() => null),
        productsRes.json().catch(() => null),
      ]);

      if (!opnamesRes.ok || !opnamesJson?.success) {
        setLoadError(
          opnamesJson?.message ?? "Gagal memuat daftar sesi Stock Opname.",
        );
        return;
      }
      setOpnames(opnamesJson.data ?? []);
      if (productsRes.ok && productsJson?.success) {
        setProducts(productsJson.data ?? []);
      }
    } catch {
      setLoadError("Gagal terhubung ke server. Periksa koneksi internet Anda.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const filteredOpnames = useMemo(() => {
    if (statusFilter === "ALL") return opnames;
    return opnames.filter((o) => o.status === statusFilter);
  }, [opnames, statusFilter]);

  const searchableProducts = useMemo(() => {
    const kw = productSearch.trim().toLowerCase();
    const addedIds = new Set(draftLines.map((l) => l.productId));
    return products
      .filter((p) => !addedIds.has(p.id))
      .filter((p) => {
        if (!kw) return true;
        return (
          p.name.toLowerCase().includes(kw) ||
          p.sku.toLowerCase().includes(kw) ||
          (p.barcode && p.barcode.toLowerCase().includes(kw)) ||
          p.units.some((u) => u.barcode && u.barcode.toLowerCase().includes(kw))
        );
      })
      .slice(0, 8);
  }, [products, productSearch, draftLines]);

  const computedDraft = useMemo(() => {
    const rows = draftLines.map((line) => {
      const safeCounted =
        line.countedQtyBase !== "" &&
        !Number.isNaN(Number(line.countedQtyBase)) &&
        Number(line.countedQtyBase) >= 0
          ? line.countedQtyBase
          : "0";
      const calc = calculateOpnameLineVariance({
        systemQtyBase: line.systemQtyBase,
        countedQtyBase: safeCounted,
        unitCost: line.unitCost,
      });
      return { line, calc };
    });

    const summary = summarizeOpnameItems(
      rows.map((r) => ({
        varianceQtyBase: r.calc.varianceQtyBase,
        varianceValue: r.calc.varianceValue,
      })),
    );

    return { rows, summary };
  }, [draftLines]);

  function startNewOpname() {
    setFeedback(null);
    setEditorError(null);
    setConfirmFinalize(false);
    setActiveOpname(null);
    setDraftNotes("");
    setDraftLines([]);
    setProductSearch("");
    setEditorMode("NEW");
  }

  function openOpname(opname: StockOpnameDTO) {
    setFeedback(null);
    setEditorError(null);
    setConfirmFinalize(false);
    setActiveOpname(opname);
    setDraftNotes(opname.notes ?? "");

    if (opname.status === "DRAFT") {
      setDraftLines(
        opname.items.map((item) => {
          const liveProd = productMap.get(item.productId);
          return {
            productId: item.productId,
            sku: item.productSku,
            name: item.productName,
            category: item.productCategory,
            baseUnit: item.baseUnit,
            isWeighable: item.isWeighable,
            systemQtyBase:
              liveProd?.stockBalance?.qtyOnHand ?? item.systemQtyBase,
            unitCost: liveProd?.costPrice ?? item.unitCostSnapshot,
            countedQtyBase: formatQty(item.countedQtyBase),
            notes: item.notes ?? "",
          };
        }),
      );
      setEditorMode("EDIT_DRAFT");
    } else {
      setEditorMode("VIEW");
    }
  }

  function addProductToDraft(product: ProductCatalogItemDTO) {
    if (draftLines.some((l) => l.productId === product.id)) return;
    const currentQty = formatQty(product.stockBalance?.qtyOnHand ?? "0");
    setDraftLines((prev) => [
      {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        baseUnit: product.baseUnit,
        isWeighable: product.isWeighable,
        systemQtyBase: product.stockBalance?.qtyOnHand ?? "0",
        unitCost: product.costPrice,
        countedQtyBase: currentQty,
        notes: "",
      },
      ...prev,
    ]);
    setProductSearch("");
  }

  function handleAddAllActiveProducts() {
    const existingIds = new Set(draftLines.map((l) => l.productId));
    const additions: DraftLine[] = products
      .filter((p) => p.isActive && !existingIds.has(p.id))
      .map((p) => ({
        productId: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        baseUnit: p.baseUnit,
        isWeighable: p.isWeighable,
        systemQtyBase: p.stockBalance?.qtyOnHand ?? "0",
        unitCost: p.costPrice,
        countedQtyBase: formatQty(p.stockBalance?.qtyOnHand ?? "0"),
        notes: "",
      }));
    if (additions.length === 0) return;
    setDraftLines((prev) => [...prev, ...additions]);
  }

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = productSearch.trim().toLowerCase();
    if (!raw) return;

    const exact = products.find(
      (p) =>
        p.sku.toLowerCase() === raw ||
        (p.barcode && p.barcode.toLowerCase() === raw) ||
        p.units.some((u) => u.barcode && u.barcode.toLowerCase() === raw),
    );
    if (exact) {
      addProductToDraft(exact);
      searchInputRef.current?.focus();
      return;
    }
    if (searchableProducts.length === 1) {
      addProductToDraft(searchableProducts[0]);
      searchInputRef.current?.focus();
    }
  }

  function updateDraftLine(
    productId: string,
    patch: Partial<Pick<DraftLine, "countedQtyBase" | "notes">>,
  ) {
    setDraftLines((prev) =>
      prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)),
    );
  }

  function removeDraftLine(productId: string) {
    setDraftLines((prev) => prev.filter((l) => l.productId !== productId));
  }

  async function saveDraftAndReturn(finalizeAfter = false) {
    setEditorError(null);
    if (draftLines.length === 0) {
      setEditorError(
        "Tambahkan minimal 1 produk sebelum menyimpan sesi Stock Opname.",
      );
      return;
    }

    for (const line of draftLines) {
      if (
        line.countedQtyBase.trim() === "" ||
        Number.isNaN(Number(line.countedQtyBase)) ||
        Number(line.countedQtyBase) < 0
      ) {
        setEditorError(
          `Jumlah fisik untuk "${line.name}" harus angka 0 atau lebih.`,
        );
        return;
      }
      if (
        !line.isWeighable &&
        !new Decimal(line.countedQtyBase).isInteger()
      ) {
        setEditorError(
          `Jumlah fisik untuk "${line.name}" (non-timbangan) harus berupa bilangan bulat.`,
        );
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        notes: draftNotes.trim() || null,
        items: draftLines.map((l) => ({
          productId: l.productId,
          countedQtyBase: new Decimal(l.countedQtyBase).toFixed(3),
          notes: l.notes.trim() || null,
        })),
      };

      const isEdit = editorMode === "EDIT_DRAFT" && activeOpname;
      const endpoint = isEdit
        ? `/api/inventory/opnames/${activeOpname.id}`
        : "/api/inventory/opnames";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setEditorError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal menyimpan draft Stock Opname.",
        );
        return;
      }

      const saved = json.data as StockOpnameDTO;
      setActiveOpname(saved);
      setEditorMode("EDIT_DRAFT");

      if (finalizeAfter) {
        await executeFinalize(saved.id);
        return;
      }

      setFeedback({
        type: "success",
        text: json.message ?? `Draft ${saved.opnameNumber} berhasil disimpan.`,
      });
      await loadData();
    } catch {
      setEditorError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function executeFinalize(opnameId: string) {
    setFinalizing(true);
    setEditorError(null);
    try {
      const res = await fetch(`/api/inventory/opnames/${opnameId}/finalize`, {
        method: "POST",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setEditorError(
          json?.message ?? "Gagal memfinalisasi Stock Opname.",
        );
        return;
      }

      const completed = json.data as StockOpnameDTO;
      setActiveOpname(completed);
      setConfirmFinalize(false);
      setEditorMode("VIEW");
      setFeedback({
        type: "success",
        text: json.message ?? `Stock Opname ${completed.opnameNumber} selesai.`,
      });
      await loadData();
    } catch {
      setEditorError("Gagal terhubung ke server saat finalisasi opname.");
    } finally {
      setFinalizing(false);
    }
  }

  async function handleCancelDraft() {
    if (!activeOpname || activeOpname.status !== "DRAFT") return;
    setCancelling(true);
    setEditorError(null);
    try {
      const res = await fetch(`/api/inventory/opnames/${activeOpname.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setEditorError(json?.message ?? "Gagal membatalkan draft opname.");
        return;
      }
      setFeedback({
        type: "success",
        text: json.message ?? "Draft Stock Opname dibatalkan.",
      });
      setActiveOpname(null);
      setEditorMode("LIST");
      await loadData();
    } catch {
      setEditorError("Gagal terhubung ke server.");
    } finally {
      setCancelling(false);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat modul Stock Opname fisik..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Stock Opname
          </h1>
          <p className="mt-2 text-xs text-slate-600">
            {loadError ?? "Terjadi kendala saat memuat data."}
          </p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            Coba Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  if (auth.role === "CASHIER") {
    return (
      <WorkspaceShell auth={auth}>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-2xl px-4 py-16"
        >
          <div className="rounded-2xl border border-canvas-border bg-white p-8 text-center shadow-2xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-800">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-slate-900">
              Akses Stock Opname Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Modul Stock Opname fisik hanya dapat diakses oleh{" "}
              <strong>OWNER</strong>, <strong>ADMIN</strong>, atau{" "}
              <strong>STOCK_KEEPER</strong>.
            </p>
            <Link
              href="/products"
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Kembali ke Produk &amp; Stok
            </Link>
          </div>
        </main>
      </WorkspaceShell>
    );
  }

  const canFinalize = auth.role === "OWNER" || auth.role === "ADMIN";

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-5 px-3 py-4 sm:px-4 sm:py-6"
      >
        {/* Header */}
        <div className="ledger-divider flex flex-col justify-between gap-3 pb-4 sm:flex-row sm:items-end">
          <div>
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-copper-ink">
              <span>STOCK OPNAME FISIK</span>
              <span>·</span>
              <span>
                [{auth.store.code}] {auth.store.name}
              </span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Rekonsiliasi &amp; Stock Opname Cabang
            </h1>
            <p className="mt-1 text-xs text-ink-muted sm:text-sm">
              Hitung stok fisik di gudang/rak, periksa selisih kuantitas dan
              nilai HPP, lalu finalisasi untuk memperbarui saldo &amp; kartu
              stok secara atomik.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {editorMode !== "LIST" ? (
              <button
                type="button"
                onClick={() => {
                  setEditorMode("LIST");
                  setActiveOpname(null);
                  setConfirmFinalize(false);
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Daftar Sesi Opname</span>
              </button>
            ) : (
              <>
                <Link
                  href="/products"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <Package className="h-4 w-4" aria-hidden="true" />
                  <span>Katalog Produk</span>
                </Link>
                <button
                  type="button"
                  onClick={startNewOpname}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-copper px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-copper-hover"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Mulai Sesi Opname Baru</span>
                </button>
              </>
            )}
          </div>
        </div>

        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi"
              className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-800"
          >
            {loadError}
          </div>
        )}

        {/* =============================================================== */}
        {/* MODE 1: DAFTAR SESI STOCK OPNAME                                */}
        {/* =============================================================== */}
        {editorMode === "LIST" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: `Semua (${opnames.length})` },
                  {
                    id: "DRAFT",
                    label: `Draft (${opnames.filter((o) => o.status === "DRAFT").length})`,
                  },
                  {
                    id: "COMPLETED",
                    label: `Selesai (${opnames.filter((o) => o.status === "COMPLETED").length})`,
                  },
                  {
                    id: "CANCELLED",
                    label: `Dibatalkan (${opnames.filter((o) => o.status === "CANCELLED").length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-10 rounded-xl border px-3.5 text-xs font-bold transition ${
                    statusFilter === tab.id
                      ? "border-pine bg-pine text-white"
                      : "border-canvas-border bg-white text-slate-700 hover:border-pine"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredOpnames.length === 0 ? (
              <div className="rounded-2xl border border-canvas-border bg-white p-12 text-center shadow-2xs">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <ClipboardCheck className="h-7 w-7" aria-hidden="true" />
                </div>
                <h2 className="mt-4 text-base font-extrabold text-slate-900">
                  Belum Ada Sesi Stock Opname
                </h2>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
                  Buat sesi baru untuk menghitung stok fisik rak/gudang dan
                  mencatat selisih stok secara teraudit.
                </p>
                <button
                  type="button"
                  onClick={startNewOpname}
                  className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Mulai Sesi Opname Pertama</span>
                </button>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {filteredOpnames.map((opn) => {
                  const badge = STATUS_BADGE[opn.status];
                  const netVal = Number(opn.totalVarianceValue);
                  return (
                    <article
                      key={opn.id}
                      className="flex flex-col justify-between rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-sm font-extrabold text-slate-900">
                              {opn.opnameNumber}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-600">
                              Dibuat: {opn.createdAtJakarta} · {opn.createdByName}
                            </div>
                          </div>
                          <span
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-surface-muted/60 p-2.5 text-center text-xs">
                          <div>
                            <div className="text-[10px] font-bold text-slate-600">
                              SKU Dihitung
                            </div>
                            <div className="mt-0.5 font-extrabold text-slate-900">
                              {opn.itemCount}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold text-slate-600">
                              SKU Selisih
                            </div>
                            <div className="mt-0.5 font-extrabold text-amber-900">
                              {opn.changedItemCount}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold text-slate-600">
                              Nilai Selisih
                            </div>
                            <div
                              className={`mt-0.5 font-extrabold tabular-nums ${
                                netVal < 0
                                  ? "text-red-700"
                                  : netVal > 0
                                    ? "text-emerald-800"
                                    : "text-slate-800"
                              }`}
                            >
                              {formatRupiah(netVal)}
                            </div>
                          </div>
                        </div>

                        {opn.notes && (
                          <p className="line-clamp-2 text-xs text-slate-600">
                            {opn.notes}
                          </p>
                        )}
                      </div>

                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() => openOpname(opn)}
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-xs font-extrabold text-slate-900 transition hover:bg-slate-100"
                        >
                          {opn.status === "DRAFT"
                            ? "Lanjutkan Hitung / Finalisasi"
                            : "Lihat Rincian Opname"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* =============================================================== */}
        {/* MODE 2: FORM BUAT / EDIT DRAFT OPNAME                           */}
        {/* =============================================================== */}
        {(editorMode === "NEW" || editorMode === "EDIT_DRAFT") && (
          <section className="space-y-4">
            {/* Ringkasan KPI Draft */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <div className="rounded-2xl border border-canvas-border bg-white p-3.5">
                <div className="text-[11px] font-bold text-slate-600">
                  Sesi Opname
                </div>
                <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                  {activeOpname?.opnameNumber ?? "Draft Baru"}
                </div>
              </div>
              <div className="rounded-2xl border border-canvas-border bg-white p-3.5">
                <div className="text-[11px] font-bold text-slate-600">
                  SKU Dihitung
                </div>
                <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-slate-900">
                  {computedDraft.summary.itemCount}
                </div>
              </div>
              <div className="rounded-2xl border border-canvas-border bg-white p-3.5">
                <div className="text-[11px] font-bold text-slate-600">
                  SKU Ada Selisih
                </div>
                <div className="mt-1 font-display text-xl font-extrabold tabular-nums text-amber-900">
                  {computedDraft.summary.changedItemCount}
                </div>
              </div>
              <div className="rounded-2xl border border-canvas-border bg-white p-3.5">
                <div className="text-[11px] font-bold text-slate-600">
                  Lebih / Kurang (Qty)
                </div>
                <div className="mt-1 text-xs font-extrabold tabular-nums">
                  <span className="text-emerald-800">
                    +{formatQty(computedDraft.summary.totalPositiveVarianceQty)}
                  </span>{" "}
                  /{" "}
                  <span className="text-red-700">
                    {formatQty(computedDraft.summary.totalNegativeVarianceQty)}
                  </span>
                </div>
              </div>
              <div className="col-span-2 rounded-2xl border border-canvas-border bg-pine p-3.5 text-white lg:col-span-1">
                <div className="text-[11px] font-bold text-[#d8ede4]">
                  Nilai Selisih Bersih
                </div>
                <div className="mt-1 font-display text-lg font-extrabold tabular-nums">
                  {formatRupiah(computedDraft.summary.totalVarianceValue)}
                </div>
              </div>
            </div>

            {editorError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{editorError}</span>
              </div>
            )}

            {/* Bar Tambah Produk & Catatan */}
            <div className="grid gap-4 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-7">
                <label
                  htmlFor="opname-product-search"
                  className="block text-xs font-extrabold text-slate-900"
                >
                  Scan Barcode atau Cari Produk untuk Dihitung
                </label>
                <form onSubmit={handleSearchSubmit} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      id="opname-product-search"
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Ketik nama produk, SKU, atau scan barcode lalu Enter..."
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-10 text-xs font-semibold text-slate-900 focus:border-emerald-700"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddAllActiveProducts}
                    className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                  >
                    + Muat Semua Aktif
                  </button>
                </form>

                {productSearch.trim() !== "" && (
                  <div className="rounded-xl border border-slate-200 bg-surface-muted p-2">
                    {searchableProducts.length === 0 ? (
                      <div className="px-2 py-1.5 text-xs text-slate-600">
                        Produk tidak ditemukan atau sudah ada di daftar hitung.
                      </div>
                    ) : (
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {searchableProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => addProductToDraft(p)}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs transition hover:border-emerald-700"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold text-slate-900">
                                {p.name}
                              </div>
                              <div className="font-mono text-[10px] text-slate-600">
                                {p.sku} · Sistem:{" "}
                                {formatQty(p.stockBalance?.qtyOnHand ?? "0")}{" "}
                                {p.baseUnit}
                              </div>
                            </div>
                            <Plus
                              className="h-4 w-4 shrink-0 text-emerald-700"
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2 lg:col-span-5">
                <label
                  htmlFor="opname-notes"
                  className="block text-xs font-extrabold text-slate-900"
                >
                  Catatan Sesi Opname (Opsional)
                </label>
                <input
                  id="opname-notes"
                  type="text"
                  maxLength={500}
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder="Contoh: Opname akhir bulan rak sembako & minuman"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-xs text-slate-900 focus:border-emerald-700"
                />
              </div>
            </div>

            {/* Tabel Item Hitung Fisik */}
            <div className="overflow-x-auto rounded-2xl border border-canvas-border bg-white shadow-2xs">
              {computedDraft.rows.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-600">
                  Belum ada produk dalam daftar hitung. Cari/scan produk di atas
                  atau klik <strong>+ Muat Semua Aktif</strong>.
                </div>
              ) : (
                <table className="w-full min-w-190 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-canvas-border bg-surface-muted font-extrabold text-slate-700">
                      <th className="px-3.5 py-3">Produk</th>
                      <th className="px-3 py-3 text-right">Stok Sistem</th>
                      <th className="px-3 py-3 text-right">Hitung Fisik</th>
                      <th className="px-3 py-3 text-right">Selisih Qty</th>
                      <th className="px-3 py-3 text-right">Nilai Selisih</th>
                      <th className="px-3 py-3">Catatan Item</th>
                      <th className="px-3 py-3 text-right">Hapus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {computedDraft.rows.map(({ line, calc }) => {
                      const varNum = calc.varianceQtyBase.toNumber();
                      return (
                        <tr key={line.productId} className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2.5">
                            <div className="font-bold text-slate-900">
                              {line.name}
                            </div>
                            <div className="font-mono text-[11px] text-slate-600">
                              {line.sku} · {line.baseUnit}
                              {line.isWeighable ? " (Timbangan)" : ""}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-700">
                            {formatQty(calc.systemQtyBase)} {line.baseUnit}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <input
                              type="number"
                              aria-label={`Jumlah fisik ${line.name}`}
                              min="0"
                              step={line.isWeighable ? "0.001" : "1"}
                              inputMode={
                                line.isWeighable ? "decimal" : "numeric"
                              }
                              value={line.countedQtyBase}
                              onChange={(e) =>
                                updateDraftLine(line.productId, {
                                  countedQtyBase: e.target.value,
                                })
                              }
                              className="h-10 w-24 rounded-lg border border-slate-300 bg-white px-2 text-right font-bold tabular-nums text-slate-900 focus:border-emerald-700"
                            />
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-extrabold tabular-nums ${
                              varNum > 0
                                ? "text-emerald-800"
                                : varNum < 0
                                  ? "text-red-700"
                                  : "text-slate-500"
                            }`}
                          >
                            {varNum > 0 ? "+" : ""}
                            {formatQty(calc.varianceQtyBase)} {line.baseUnit}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-extrabold tabular-nums ${
                              calc.varianceValue.gt(0)
                                ? "text-emerald-800"
                                : calc.varianceValue.lt(0)
                                  ? "text-red-700"
                                  : "text-slate-500"
                            }`}
                          >
                            {formatRupiah(calc.varianceValue)}
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              maxLength={255}
                              aria-label={`Catatan ${line.name}`}
                              value={line.notes}
                              onChange={(e) =>
                                updateDraftLine(line.productId, {
                                  notes: e.target.value,
                                })
                              }
                              placeholder="Alasan selisih (opsional)"
                              className="h-10 w-full min-w-36 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-emerald-700"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => removeDraftLine(line.productId)}
                              aria-label={`Hapus ${line.name} dari opname`}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Panel Konfirmasi Finalisasi */}
            {confirmFinalize && canFinalize && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                <div className="font-extrabold">
                  Konfirmasi Finalisasi Stock Opname
                </div>
                <p className="mt-1 leading-relaxed">
                  Finalisasi akan membaca saldo stok sistem terkini secara
                  atomik, menyesuaikan stok untuk{" "}
                  <strong>{computedDraft.summary.changedItemCount} SKU</strong>{" "}
                  yang memiliki selisih (estimasi nilai selisih bersih{" "}
                  <strong>
                    {formatRupiah(computedDraft.summary.totalVarianceValue)}
                  </strong>
                  ), serta menulis catatan permanen pada Kartu Stok dan Audit
                  Log. Aksi ini tidak dapat dibatalkan.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving || finalizing}
                    onClick={() => void saveDraftAndReturn(true)}
                    className="min-h-11 rounded-xl bg-emerald-800 px-5 text-xs font-extrabold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {finalizing || saving
                      ? "Memfinalisasi..."
                      : "Ya, Finalisasi & Sesuaikan Stok"}
                  </button>
                  <button
                    type="button"
                    disabled={saving || finalizing}
                    onClick={() => setConfirmFinalize(false)}
                    className="min-h-11 rounded-xl border border-amber-400 bg-white px-4 text-xs font-bold text-amber-950 hover:bg-amber-100"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            {/* Bilah Aksi Bawah */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
              <div>
                {editorMode === "EDIT_DRAFT" && activeOpname && (
                  <button
                    type="button"
                    disabled={saving || finalizing || cancelling}
                    onClick={() => void handleCancelDraft()}
                    className="min-h-11 rounded-xl border border-red-200 bg-white px-4 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    {cancelling ? "Membatalkan..." : "Batalkan Draft"}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving || finalizing || draftLines.length === 0}
                  onClick={() => void saveDraftAndReturn(false)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-5 text-xs font-extrabold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan Draft"}
                </button>

                {canFinalize ? (
                  <button
                    type="button"
                    disabled={saving || finalizing || draftLines.length === 0}
                    onClick={() => setConfirmFinalize(true)}
                    className="min-h-11 rounded-xl bg-copper px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-copper-hover disabled:opacity-50"
                  >
                    Finalisasi Opname
                  </button>
                ) : (
                  <span className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900">
                    Simpan sebagai Draft (finalisasi khusus OWNER / ADMIN)
                  </span>
                )}
              </div>
            </div>
          </section>
        )}

        {/* =============================================================== */}
        {/* MODE 3: DETAIL OPNAME SELESAI / DIBATALKAN (READ-ONLY)          */}
        {/* =============================================================== */}
        {editorMode === "VIEW" && activeOpname && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-mono text-lg font-extrabold text-slate-900">
                      {activeOpname.opnameNumber}
                    </h2>
                    <span
                      className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${STATUS_BADGE[activeOpname.status].className}`}
                    >
                      {STATUS_BADGE[activeOpname.status].label}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    Dibuat: {activeOpname.createdAtJakarta} oleh{" "}
                    <strong>{activeOpname.createdByName}</strong>
                    {activeOpname.completedAtJakarta && (
                      <>
                        {" "}
                        · Difinalisasi: {activeOpname.completedAtJakarta} oleh{" "}
                        <strong>{activeOpname.completedByName}</strong>
                      </>
                    )}
                  </div>
                  {activeOpname.notes && (
                    <p className="mt-2 rounded-xl bg-surface-muted px-3 py-2 text-xs text-slate-700">
                      Catatan: {activeOpname.notes}
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <div className="text-[11px] font-bold text-slate-600">
                    Total Nilai Selisih Bersih
                  </div>
                  <div
                    className={`font-display text-xl font-extrabold tabular-nums ${
                      Number(activeOpname.totalVarianceValue) < 0
                        ? "text-red-700"
                        : Number(activeOpname.totalVarianceValue) > 0
                          ? "text-emerald-800"
                          : "text-slate-900"
                    }`}
                  >
                    {formatRupiah(activeOpname.totalVarianceValue)}
                  </div>
                </div>
              </div>

              <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-170 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-surface-muted font-extrabold text-slate-700">
                      <th className="px-3.5 py-3">Produk</th>
                      <th className="px-3 py-3 text-right">Stok Sistem</th>
                      <th className="px-3 py-3 text-right">Hitung Fisik</th>
                      <th className="px-3 py-3 text-right">Selisih Qty</th>
                      <th className="px-3 py-3 text-right">HPP Snapshot</th>
                      <th className="px-3 py-3 text-right">Nilai Selisih</th>
                      <th className="px-3 py-3">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeOpname.items.map((item) => {
                      const varQty = Number(item.varianceQtyBase);
                      const varVal = Number(item.varianceValue);
                      return (
                        <tr key={item.id}>
                          <td className="px-3.5 py-2.5">
                            <div className="font-bold text-slate-900">
                              {item.productName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-600">
                              {item.productSku}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                            {formatQty(item.systemQtyBase)} {item.baseUnit}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-900">
                            {formatQty(item.countedQtyBase)} {item.baseUnit}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-extrabold tabular-nums ${
                              varQty > 0
                                ? "text-emerald-800"
                                : varQty < 0
                                  ? "text-red-700"
                                  : "text-slate-500"
                            }`}
                          >
                            {varQty > 0 ? "+" : ""}
                            {formatQty(item.varianceQtyBase)} {item.baseUnit}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                            {formatRupiah(item.unitCostSnapshot)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-extrabold tabular-nums ${
                              varVal > 0
                                ? "text-emerald-800"
                                : varVal < 0
                                  ? "text-red-700"
                                  : "text-slate-500"
                            }`}
                          >
                            {formatRupiah(item.varianceValue)}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {item.notes || "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>
    </WorkspaceShell>
  );
}
