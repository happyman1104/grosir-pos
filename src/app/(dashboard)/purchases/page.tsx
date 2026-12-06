"use client";

import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Lock,
  PackageCheck,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
  X,
  XCircle,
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
import type { VerifiedAuthContext } from "@/types/auth";
import type { PurchaseOrderStatus } from "@/types/enums";
import type { ProductCatalogItemDTO } from "@/types/inventory";
import type { PurchaseOrderDTO, SupplierDTO } from "@/types/procurement";

type StatusFilter = "ALL" | PurchaseOrderStatus;

interface DraftPoRow {
  productId: string;
  productUnitId: string;
  orderedQty: string;
  unitCost: string;
}

const PO_STATUS_META: Record<
  PurchaseOrderStatus,
  { label: string; className: string }
> = {
  DRAFT: { label: "Draf", className: "bg-slate-200 text-slate-800" },
  ORDERED: { label: "Dipesan", className: "bg-amber-100 text-amber-900" },
  PARTIAL_RECEIVED: {
    label: "Diterima Sebagian",
    className: "bg-blue-100 text-blue-900",
  },
  RECEIVED: {
    label: "Diterima Penuh",
    className: "bg-emerald-100 text-emerald-900",
  },
  CANCELLED: { label: "Dibatalkan", className: "bg-red-100 text-red-800" },
};

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatQty(value: string): string {
  const num = Number(value);
  if (Number.isNaN(num)) return value;
  return Number.isInteger(num)
    ? num.toLocaleString("id-ID")
    : num.toFixed(3).replace(/\.?0+$/, "");
}

export default function PurchasesPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [orders, setOrders] = useState<PurchaseOrderDTO[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>([]);
  const [products, setProducts] = useState<ProductCatalogItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [search, setSearch] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Modal Buat PO Baru
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [submitImmediately, setSubmitImmediately] = useState(true);
  const [discountTotal, setDiscountTotal] = useState("0");
  const [taxTotal, setTaxTotal] = useState("0");
  const [poNotes, setPoNotes] = useState("");
  const [draftRows, setDraftRows] = useState<DraftPoRow[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Modal Pratinjau / Cetak PO
  const [activeDoc, setActiveDoc] = useState<PurchaseOrderDTO | null>(null);

  // Modal Terima Barang PO (Bertahap)
  const [receivingPo, setReceivingPo] = useState<PurchaseOrderDTO | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>(
    {},
  );
  const [updateProductCost, setUpdateProductCost] = useState(true);
  const [receiveNotes, setReceiveNotes] = useState("");

  // Modal Batalkan PO
  const [cancellingPo, setCancellingPo] = useState<PurchaseOrderDTO | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState("");

  const fetchOrders = useCallback(
    async (
      nextStatus: StatusFilter,
      nextSupplierId: string,
      nextSearch: string,
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ status: nextStatus });
        if (nextSupplierId) qs.set("supplierId", nextSupplierId);
        if (nextSearch.trim()) qs.set("search", nextSearch.trim());

        const res = await fetch(`/api/purchases?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.push("/login?reason=expired");
          return;
        }
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setError(json?.message ?? "Gagal memuat daftar Purchase Order.");
          return;
        }
        setOrders(json.data);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setError("Gagal terhubung ke server.");
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [router],
  );

  const openCreateModalWithData = useCallback(
    (
      supList: SupplierDTO[],
      prodList: ProductCatalogItemDTO[],
      preferredSupplierId?: string,
    ) => {
      const targetSup =
        supList.find((s) => s.id === preferredSupplierId) ?? supList[0];
      setSelectedSupplierId(targetSup?.id ?? "");
      setSubmitImmediately(true);
      setDiscountTotal("0");
      setTaxTotal("0");
      setPoNotes("");

      const firstProd = prodList[0];
      if (firstProd) {
        const baseUnit =
          firstProd.units.find((u) => u.isBaseUnit) ?? firstProd.units[0];
        const factor = Number(baseUnit?.factorToBase ?? 1) || 1;
        const estCost = Math.round((Number(firstProd.costPrice) || 0) * factor);
        setDraftRows([
          {
            productId: firstProd.id,
            productUnitId: baseUnit?.id ?? "",
            orderedQty: "1",
            unitCost: String(estCost),
          },
        ]);
      } else {
        setDraftRows([]);
      }
      setError(null);
      setCreateOpen(true);
    },
    [],
  );

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login?reason=expired");
        return;
      }
      const meJson = await meRes.json().catch(() => null);
      if (!meRes.ok || !meJson?.success) {
        setAuthError(meJson?.message ?? "Gagal memuat sesi pengguna.");
        setLoading(false);
        return;
      }
      const verified = meJson.data as VerifiedAuthContext;
      setAuth(verified);
      if (verified.role === "CASHIER") {
        setLoading(false);
        return;
      }

      const [, supRes, prodRes] = await Promise.all([
        fetchOrders("ALL", "", ""),
        fetch("/api/suppliers?status=ACTIVE"),
        fetch("/api/products?status=ACTIVE"),
      ]);

      const supJson = await supRes.json().catch(() => null);
      const prodJson = await prodRes.json().catch(() => null);

      const loadedSups: SupplierDTO[] =
        supRes.ok && supJson?.success ? supJson.data : [];
      const loadedProds: ProductCatalogItemDTO[] =
        prodRes.ok && prodJson?.success ? prodJson.data : [];

      setSuppliers(loadedSups);
      setProducts(loadedProds);

      if (typeof window !== "undefined") {
        const presetSupplier = new URLSearchParams(window.location.search).get(
          "supplierId",
        );
        if (presetSupplier && loadedSups.some((s) => s.id === presetSupplier)) {
          openCreateModalWithData(loadedSups, loadedProds, presetSupplier);
        }
      }
    } catch {
      setAuthError("Gagal terhubung ke server.");
      setLoading(false);
    }
  }, [router, fetchOrders, openCreateModalWithData]);

  useEffect(() => {
    bootstrap();
    return () => abortRef.current?.abort();
  }, [bootstrap]);

  const draftSummary = useMemo(() => {
    const subtotal = draftRows.reduce((acc, row) => {
      const q = Number(row.orderedQty) || 0;
      const c = Number(row.unitCost) || 0;
      return acc + q * c;
    }, 0);
    const disc = Math.min(subtotal, Math.max(0, Number(discountTotal) || 0));
    const tax = Math.max(0, Number(taxTotal) || 0);
    const grandTotal = Math.max(0, subtotal - disc + tax);
    return { subtotal, disc, tax, grandTotal };
  }, [draftRows, discountTotal, taxTotal]);

  function addDraftRow() {
    const firstProd = products[0];
    if (!firstProd) return;
    const baseUnit =
      firstProd.units.find((u) => u.isBaseUnit) ?? firstProd.units[0];
    const factor = Number(baseUnit?.factorToBase ?? 1) || 1;
    const estCost = Math.round((Number(firstProd.costPrice) || 0) * factor);
    setDraftRows((prev) => [
      ...prev,
      {
        productId: firstProd.id,
        productUnitId: baseUnit?.id ?? "",
        orderedQty: "1",
        unitCost: String(estCost),
      },
    ]);
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: selectedSupplierId,
          submitImmediately,
          discountTotal: discountTotal || "0",
          taxTotal: taxTotal || "0",
          notes: poNotes.trim() || null,
          items: draftRows.map((r) => ({
            productId: r.productId,
            productUnitId: r.productUnitId || null,
            orderedQty: r.orderedQty,
            unitCost: r.unitCost,
          })),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal membuat Purchase Order.",
        );
        return;
      }
      setCreateOpen(false);
      setSuccessMsg(json.message);
      await fetchOrders(statusFilter, supplierFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkOrdered(po: PurchaseOrderDTO) {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/purchases/${po.id}/order`, {
        method: "POST",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.message ?? "Gagal mengirim PO ke pemasok.");
        return;
      }
      setSuccessMsg(json.message);
      await fetchOrders(statusFilter, supplierFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  function openReceiveModal(po: PurchaseOrderDTO) {
    const init: Record<string, string> = {};
    for (const item of po.items) {
      init[item.id] = formatQty(item.remainingQty).replace(/\./g, "");
    }
    setReceiveQtyMap(init);
    setUpdateProductCost(true);
    setReceiveNotes("");
    setError(null);
    setReceivingPo(po);
  }

  async function handleReceiveSubmit(e: FormEvent) {
    e.preventDefault();
    if (!receivingPo) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/purchases/${receivingPo.id}/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updateProductCost,
          notes: receiveNotes.trim() || null,
          items: receivingPo.items
            .filter((i) => Number(i.remainingQty) > 0)
            .map((item) => ({
              poItemId: item.id,
              receiveQty: receiveQtyMap[item.id] || "0",
            })),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal memproses penerimaan barang PO.",
        );
        return;
      }
      setReceivingPo(null);
      setSuccessMsg(json.message);
      await fetchOrders(statusFilter, supplierFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelSubmit(e: FormEvent) {
    e.preventDefault();
    if (!cancellingPo) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/purchases/${cancellingPo.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ?? json?.message ?? "Gagal membatalkan PO.",
        );
        return;
      }
      setCancellingPo(null);
      setCancelReason("");
      setSuccessMsg(json.message);
      await fetchOrders(statusFilter, supplierFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat data pembelian (PO)..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Pembelian (PO)
          </h1>
          <p className="mt-2 text-xs text-slate-600">{authError}</p>
          <button
            type="button"
            onClick={bootstrap}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            Coba Lagi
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
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-slate-900">
              Akses Pembelian Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Modul Purchase Order hanya dapat diakses oleh Pemilik, Admin, atau
              Petugas Gudang.
            </p>
            <Link
              href="/dashboard"
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </main>
      </WorkspaceShell>
    );
  }

  const isManager = auth.role === "OWNER" || auth.role === "ADMIN";

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-4 sm:py-6 print:hidden"
      >
        {/* Header Kompak */}
        <section className="ledger-divider flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Pembelian (PO)
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Pesanan ke pemasok, penerimaan barang bertahap, dan pembaruan HPP.
            </p>
          </div>

          <button
            type="button"
            disabled={suppliers.length === 0 || products.length === 0}
            onClick={() => openCreateModalWithData(suppliers, products)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Buat PO</span>
          </button>
        </section>

        {suppliers.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
            <span>
              Belum ada pemasok aktif. Tambahkan pemasok terlebih dahulu sebelum
              membuat PO.
            </span>
            <Link
              href="/suppliers"
              className="rounded-lg bg-amber-800 px-3 py-1.5 font-bold text-white hover:bg-amber-900"
            >
              Buka Menu Pemasok
            </Link>
          </div>
        )}

        {/* Filter Bar */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchOrders(statusFilter, supplierFilter, search);
            }}
            className="flex flex-wrap items-center gap-2.5"
          >
            <select
              aria-label="Filter status PO"
              value={statusFilter}
              onChange={(e) => {
                const nextStatus = e.target.value as StatusFilter;
                setStatusFilter(nextStatus);
                fetchOrders(nextStatus, supplierFilter, search);
              }}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
            >
              <option value="ALL">Semua Status</option>
              <option value="DRAFT">Draf</option>
              <option value="ORDERED">Dipesan</option>
              <option value="PARTIAL_RECEIVED">Diterima Sebagian</option>
              <option value="RECEIVED">Diterima Penuh</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>

            <select
              aria-label="Filter pemasok"
              value={supplierFilter}
              onChange={(e) => {
                const nextSup = e.target.value;
                setSupplierFilter(nextSup);
                fetchOrders(statusFilter, nextSup, search);
              }}
              className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
            >
              <option value="">Semua Pemasok</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                aria-label="Cari nomor PO atau pemasok"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="No. PO atau nama pemasok..."
                className="min-h-10 w-full rounded-xl border border-slate-300 bg-surface-muted/60 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-10 rounded-xl bg-emerald-900 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Filter
            </button>
          </form>
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Daftar PO */}
        <section className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs">
          {loading ? (
            <div className="py-12 text-center text-xs font-semibold text-slate-600">
              Memuat daftar Purchase Order...
            </div>
          ) : orders.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <FileText className="mx-auto h-9 w-9 text-slate-400" />
              <div className="mt-2 text-sm font-extrabold text-slate-800">
                Belum Ada Dokumen Purchase Order
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Klik tombol Buat PO untuk mencatat pesanan pengadaan barang ke
                pemasok.
              </p>
            </div>
          ) : (
            <>
              {/* Kartu HP/Tablet */}
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:hidden">
                {orders.map((po) => {
                  const badge = PO_STATUS_META[po.status];
                  const canReceive =
                    po.status === "ORDERED" || po.status === "PARTIAL_RECEIVED";
                  const canCancel =
                    isManager &&
                    (po.status === "DRAFT" || po.status === "ORDERED");

                  return (
                    <article
                      key={po.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5 text-xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono font-extrabold text-slate-900">
                            {po.poNumber}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="font-bold text-slate-800">
                          {po.supplierName}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>{po.itemCount} item</span>
                          <span className="font-display text-sm font-extrabold tabular-nums text-ink">
                            {formatRupiah(po.grandTotal)}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {po.createdAtJakarta}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200 pt-2.5">
                        <button
                          type="button"
                          onClick={() => setActiveDoc(po)}
                          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Detail
                        </button>
                        {po.status === "DRAFT" && (
                          <button
                            type="button"
                            onClick={() => handleMarkOrdered(po)}
                            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-amber-700 px-2.5 text-[11px] font-bold text-white hover:bg-amber-800"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Kirim PO
                          </button>
                        )}
                        {canReceive && (
                          <button
                            type="button"
                            onClick={() => openReceiveModal(po)}
                            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-pine px-2.5 text-[11px] font-bold text-white hover:bg-pine-deep"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            Terima
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingPo(po);
                              setCancelReason("");
                            }}
                            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Batal
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Tabel Desktop */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-220 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-canvas-border bg-surface-muted font-bold text-ink">
                      <th className="px-4 py-3">No. PO &amp; Tanggal</th>
                      <th className="px-4 py-3">Pemasok</th>
                      <th className="px-4 py-3 text-right">Jml Item</th>
                      <th className="px-4 py-3 text-right">Total PO</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((po) => {
                      const badge = PO_STATUS_META[po.status];
                      const canReceive =
                        po.status === "ORDERED" ||
                        po.status === "PARTIAL_RECEIVED";
                      const canCancel =
                        isManager &&
                        (po.status === "DRAFT" || po.status === "ORDERED");

                      return (
                        <tr key={po.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3">
                            <div className="font-mono font-extrabold text-slate-900">
                              {po.poNumber}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {po.createdAtJakarta}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">
                              {po.supplierName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {po.supplierCode}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                            {po.itemCount} item
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold tabular-nums text-slate-900">
                            {formatRupiah(po.grandTotal)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-extrabold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setActiveDoc(po)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                              >
                                <Printer className="h-3.5 w-3.5" />
                                Cetak PO
                              </button>
                              {po.status === "DRAFT" && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkOrdered(po)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-amber-700 px-2.5 text-[11px] font-bold text-white hover:bg-amber-800"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  Kirim
                                </button>
                              )}
                              {canReceive && (
                                <button
                                  type="button"
                                  onClick={() => openReceiveModal(po)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-pine px-2.5 text-[11px] font-bold text-white hover:bg-pine-deep"
                                >
                                  <PackageCheck className="h-3.5 w-3.5" />
                                  Terima Barang
                                </button>
                              )}
                              {canCancel && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancellingPo(po);
                                    setCancelReason("");
                                  }}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                                >
                                  Batalkan
                                </button>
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
        </section>
      </main>

      {/* Modal Buat PO Baru */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-po-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4 print:hidden"
        >
          <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2
                id="create-po-title"
                className="font-display text-base font-extrabold text-ink"
              >
                Buat Purchase Order (PO)
              </h2>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setCreateOpen(false)}
                className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateSubmit}
              className="space-y-4 overflow-y-auto p-5 text-xs"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Pemasok *
                  </label>
                  <select
                    required
                    value={selectedSupplierId}
                    onChange={(e) => setSelectedSupplierId(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-900"
                  >
                    {suppliers.map((sup) => (
                      <option key={sup.id} value={sup.id}>
                        [{sup.code}] {sup.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Cabang Penerima
                  </label>
                  <div className="flex min-h-10 items-center rounded-xl border border-slate-200 bg-surface-muted px-3 font-bold text-slate-700">
                    [{auth.store.code}] {auth.store.name}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    Daftar Barang Dipesan
                  </span>
                  <button
                    type="button"
                    onClick={addDraftRow}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-pine-tint px-3 font-bold text-pine hover:bg-emerald-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Item
                  </button>
                </div>

                {draftRows.map((row, idx) => {
                  const selectedProd = products.find(
                    (p) => p.id === row.productId,
                  );
                  const selectedUnit = selectedProd?.units.find(
                    (u) => u.id === row.productUnitId,
                  );
                  const factor = Number(selectedUnit?.factorToBase ?? 1) || 1;
                  const unitCostBase =
                    factor > 0 ? (Number(row.unitCost) || 0) / factor : 0;

                  return (
                    <div
                      key={idx}
                      className="space-y-1.5 rounded-xl border border-slate-200 bg-surface-muted/60 p-2.5"
                    >
                      <div className="grid grid-cols-12 items-center gap-2">
                        <select
                          aria-label="Produk"
                          value={row.productId}
                          onChange={(e) => {
                            const nextProd = products.find(
                              (p) => p.id === e.target.value,
                            );
                            const defUnit =
                              nextProd?.units.find((u) => u.isBaseUnit) ??
                              nextProd?.units[0];
                            const f = Number(defUnit?.factorToBase ?? 1) || 1;
                            const est = Math.round(
                              (Number(nextProd?.costPrice) || 0) * f,
                            );
                            setDraftRows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      productId: e.target.value,
                                      productUnitId: defUnit?.id ?? "",
                                      unitCost: String(est),
                                    }
                                  : item,
                              ),
                            );
                          }}
                          className="col-span-12 min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-semibold text-slate-900 sm:col-span-4"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Satuan PO"
                          value={row.productUnitId}
                          onChange={(e) => {
                            const nextUnit = selectedProd?.units.find(
                              (u) => u.id === e.target.value,
                            );
                            const f = Number(nextUnit?.factorToBase ?? 1) || 1;
                            const est = Math.round(
                              (Number(selectedProd?.costPrice) || 0) * f,
                            );
                            setDraftRows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      productUnitId: e.target.value,
                                      unitCost: String(est),
                                    }
                                  : item,
                              ),
                            );
                          }}
                          className="col-span-5 min-h-9 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-800 sm:col-span-2"
                        >
                          {(selectedProd?.units ?? []).map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.unitName}
                            </option>
                          ))}
                        </select>

                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          required
                          aria-label="Qty pesan"
                          placeholder="Qty"
                          value={row.orderedQty}
                          onChange={(e) =>
                            setDraftRows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, orderedQty: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="col-span-3 min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-right font-bold tabular-nums text-slate-900 sm:col-span-2"
                        />

                        <input
                          type="number"
                          step="any"
                          min="0"
                          required
                          aria-label="Harga beli per satuan"
                          placeholder="Harga beli"
                          value={row.unitCost}
                          onChange={(e) =>
                            setDraftRows((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, unitCost: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="col-span-3 min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-right font-bold tabular-nums text-slate-900 sm:col-span-3"
                        />

                        <button
                          type="button"
                          disabled={draftRows.length <= 1}
                          aria-label="Hapus item"
                          onClick={() =>
                            setDraftRows((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          className="col-span-1 flex min-h-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap justify-between px-1 text-[11px] text-slate-600">
                        <span>
                          Modal per {selectedProd?.baseUnit ?? "satuan dasar"}:{" "}
                          <strong>{formatRupiah(unitCostBase)}</strong>
                        </span>
                        <span>
                          Subtotal:{" "}
                          <strong>
                            {formatRupiah(
                              (Number(row.orderedQty) || 0) *
                                (Number(row.unitCost) || 0),
                            )}
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Diskon PO (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={discountTotal}
                    onChange={(e) => setDiscountTotal(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-right font-bold tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Pajak / PPN Masuk (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={taxTotal}
                    onChange={(e) => setTaxTotal(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-right font-bold tabular-nums text-slate-900"
                  />
                </div>
                <div className="rounded-xl bg-pine p-3 text-right text-white">
                  <div className="text-[10px] font-bold text-[#a9d5c4]">
                    TOTAL PO
                  </div>
                  <div className="font-display text-lg font-extrabold tabular-nums">
                    {formatRupiah(draftSummary.grandTotal)}
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Catatan PO (Opsional)
                </label>
                <input
                  type="text"
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Contoh: Kirim sebelum jam 15.00 WIB"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-surface-muted px-3 py-2.5 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={submitImmediately}
                  onChange={(e) => setSubmitImmediately(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700"
                />
                <span>
                  Langsung tandai sebagai <strong>Dipesan</strong> (siap
                  menerima barang masuk)
                </span>
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || draftRows.length === 0}
                  className="min-h-10 rounded-xl bg-copper px-5 font-bold text-white hover:bg-copper-hover disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan Purchase Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Terima Barang PO (Bertahap) */}
      {receivingPo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receive-po-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4 print:hidden"
        >
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2
                  id="receive-po-title"
                  className="font-display text-base font-extrabold text-ink"
                >
                  Terima Barang Masuk (PO)
                </h2>
                <p className="font-mono text-[11px] text-slate-600">
                  {receivingPo.poNumber} · {receivingPo.supplierName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setReceivingPo(null)}
                className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleReceiveSubmit}
              className="space-y-3 overflow-y-auto p-5 text-xs"
            >
              <div className="space-y-2">
                {receivingPo.items.map((item) => {
                  const remaining = Number(item.remainingQty);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-surface-muted/60 p-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">
                          {item.productNameSnapshot}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600">
                          Pesan: {formatQty(item.orderedQty)}{" "}
                          {item.unitNameSnapshot} · Sudah terima:{" "}
                          {formatQty(item.receivedQty)} · Sisa:{" "}
                          <strong>{formatQty(item.remainingQty)}</strong>
                        </div>
                        <div className="text-[11px] text-emerald-800">
                          Harga beli: {formatRupiah(item.unitCost)}/
                          {item.unitNameSnapshot} (Modal dasar:{" "}
                          {formatRupiah(item.unitCostBase)}/
                          {item.baseUnitSnapshot})
                        </div>
                      </div>

                      {remaining > 0 ? (
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-bold text-slate-600">
                            Terima:
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max={remaining}
                            value={receiveQtyMap[item.id] ?? "0"}
                            onChange={(e) =>
                              setReceiveQtyMap((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="min-h-9 w-24 rounded-lg border border-slate-300 bg-white px-2.5 text-right font-bold tabular-nums text-slate-900"
                          />
                          <span className="font-semibold text-slate-600">
                            {item.unitNameSnapshot}
                          </span>
                        </div>
                      ) : (
                        <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-900">
                          Lengkap
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 font-semibold text-emerald-950">
                <input
                  type="checkbox"
                  checked={updateProductCost}
                  onChange={(e) => setUpdateProductCost(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700"
                />
                <span>
                  Perbarui harga modal (HPP rata-rata tertimbang) produk secara
                  otomatis
                </span>
              </label>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Catatan Penerimaan / No. Faktur Pemasok (Opsional)
                </label>
                <input
                  type="text"
                  value={receiveNotes}
                  onChange={(e) => setReceiveNotes(e.target.value)}
                  placeholder="Contoh: Faktur #FJ-2026-091"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setReceivingPo(null)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-10 rounded-xl bg-pine px-5 font-bold text-white hover:bg-pine-deep disabled:opacity-50"
                >
                  {submitting ? "Memproses..." : "Simpan Penerimaan & Tambah Stok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Batalkan PO */}
      {cancellingPo && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print:hidden"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h2 className="font-display text-base font-extrabold text-ink">
              Batalkan PO {cancellingPo.poNumber}?
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Dokumen PO yang dibatalkan tidak dapat menerima barang lagi.
            </p>
            <form onSubmit={handleCancelSubmit} className="mt-4 space-y-3">
              <input
                type="text"
                required
                minLength={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Alasan pembatalan PO (min. 3 karakter)"
                className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancellingPo(null)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {submitting ? "Membatalkan..." : "Ya, Batalkan PO"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal & Tampilan Cetak Dokumen PO */}
      {activeDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print:static print:bg-white print:p-0"
        >
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl print:max-h-none print:rounded-none print:border-none print:shadow-none">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 print:hidden">
              <h2 className="font-display text-base font-extrabold text-ink">
                Dokumen Purchase Order (PO)
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-pine px-3.5 text-xs font-bold text-white hover:bg-pine-deep"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak PO
                </button>
                <button
                  type="button"
                  aria-label="Tutup dokumen PO"
                  onClick={() => setActiveDoc(null)}
                  className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-4 overflow-y-auto p-6 text-xs text-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300 pb-3">
                <div>
                  <div className="text-base font-extrabold">
                    {auth.tenant.name}
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    PURCHASE ORDER (PESANAN PEMBELIAN)
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-extrabold">
                    {activeDoc.poNumber}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {activeDoc.createdAtJakarta}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Kepada Pemasok
                  </div>
                  <div className="font-bold">{activeDoc.supplierName}</div>
                  <div className="font-mono text-[11px] text-slate-600">
                    {activeDoc.supplierCode}
                    {activeDoc.supplierPhone
                      ? ` · ${activeDoc.supplierPhone}`
                      : ""}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Cabang Tujuan Kirim
                  </div>
                  <div className="font-bold">
                    [{activeDoc.storeCode}] {activeDoc.storeName}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Dibuat oleh: {activeDoc.createdByName}
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-left text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2.5 py-2">
                      Produk
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">
                      Pesan
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">
                      Diterima
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">
                      Harga Satuan
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeDoc.items.map((item) => (
                    <tr key={item.id}>
                      <td className="border border-slate-300 px-2.5 py-2">
                        <div className="font-semibold">
                          {item.productNameSnapshot}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {item.skuSnapshot}
                        </div>
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right tabular-nums">
                        {formatQty(item.orderedQty)} {item.unitNameSnapshot}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right tabular-nums">
                        {formatQty(item.receivedQty)} {item.unitNameSnapshot}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right tabular-nums">
                        {formatRupiah(item.unitCost)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right font-bold tabular-nums">
                        {formatRupiah(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="ml-auto max-w-xs space-y-1 text-right">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal</span>
                  <span className="tabular-nums">
                    {formatRupiah(activeDoc.subtotal)}
                  </span>
                </div>
                {Number(activeDoc.discountTotal) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Diskon</span>
                    <span className="tabular-nums">
                      -{formatRupiah(activeDoc.discountTotal)}
                    </span>
                  </div>
                )}
                {Number(activeDoc.taxTotal) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Pajak / PPN</span>
                    <span className="tabular-nums">
                      {formatRupiah(activeDoc.taxTotal)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-extrabold">
                  <span>Total PO</span>
                  <span className="tabular-nums">
                    {formatRupiah(activeDoc.grandTotal)}
                  </span>
                </div>
              </div>

              {activeDoc.notes && (
                <div className="text-[11px] text-slate-700">
                  <strong>Catatan:</strong> {activeDoc.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
