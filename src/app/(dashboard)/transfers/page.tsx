"use client";

import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Lock,
  PackageCheck,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { VerifiedAuthContext } from "@/types/auth";
import type { StockTransferStatus } from "@/types/enums";
import type { ProductCatalogItemDTO } from "@/types/inventory";
import type { StockTransferDTO } from "@/types/procurement";

type DirectionFilter = "ALL" | "INCOMING" | "OUTGOING";
type StatusFilter = "ALL" | StockTransferStatus;

interface DraftTransferRow {
  productId: string;
  productUnitId: string;
  qty: string;
}

const STATUS_META: Record<
  StockTransferStatus,
  { label: string; className: string }
> = {
  IN_TRANSIT: {
    label: "Dalam Perjalanan",
    className: "bg-amber-100 text-amber-900",
  },
  RECEIVED: {
    label: "Diterima Penuh",
    className: "bg-emerald-100 text-emerald-900",
  },
  PARTIAL_RECEIVED: {
    label: "Diterima Sebagian",
    className: "bg-blue-100 text-blue-900",
  },
  CANCELLED: {
    label: "Dibatalkan",
    className: "bg-red-100 text-red-800",
  },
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

export default function TransfersPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [transfers, setTransfers] = useState<StockTransferDTO[]>([]);
  const [products, setProducts] = useState<ProductCatalogItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [direction, setDirection] = useState<DirectionFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Modal Kirim Stok Baru
  const [createOpen, setCreateOpen] = useState(false);
  const [targetStoreId, setTargetStoreId] = useState("");
  const [dispatchNotes, setDispatchNotes] = useState("");
  const [draftItems, setDraftItems] = useState<DraftTransferRow[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Modal Surat Jalan / Detail
  const [activeDoc, setActiveDoc] = useState<StockTransferDTO | null>(null);

  // Modal Konfirmasi Terima Barang
  const [receivingDoc, setReceivingDoc] = useState<StockTransferDTO | null>(
    null,
  );
  const [receiveInputs, setReceiveInputs] = useState<
    Record<string, { receivedQty: string; discrepancyNotes: string }>
  >({});
  const [receiveNotes, setReceiveNotes] = useState("");

  // Modal Batalkan Transfer
  const [cancellingDoc, setCancellingDoc] = useState<StockTransferDTO | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState("");

  const fetchTransfers = useCallback(
    async (
      nextDirection: DirectionFilter,
      nextStatus: StatusFilter,
      nextSearch: string,
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          direction: nextDirection,
          status: nextStatus,
        });
        if (nextSearch.trim()) qs.set("search", nextSearch.trim());

        const res = await fetch(`/api/transfers?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.push("/login?reason=expired");
          return;
        }
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setError(json?.message ?? "Gagal memuat daftar transfer stok.");
          return;
        }
        setTransfers(json.data);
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

      const [, prodRes] = await Promise.all([
        fetchTransfers("ALL", "ALL", ""),
        fetch("/api/products?status=ACTIVE"),
      ]);
      const prodJson = await prodRes.json().catch(() => null);
      if (prodRes.ok && prodJson?.success) {
        setProducts(prodJson.data);
      }
    } catch {
      setAuthError("Gagal terhubung ke server.");
      setLoading(false);
    }
  }, [router, fetchTransfers]);

  useEffect(() => {
    bootstrap();
    return () => abortRef.current?.abort();
  }, [bootstrap]);

  const otherStores = (auth?.availableStores ?? []).filter(
    (s) => s.id !== auth?.store.id,
  );

  function openCreateModal() {
    setTargetStoreId(otherStores[0]?.id ?? "");
    setDispatchNotes("");
    const firstProd = products[0];
    setDraftItems(
      firstProd
        ? [
            {
              productId: firstProd.id,
              productUnitId:
                firstProd.units.find((u) => u.isBaseUnit)?.id ??
                firstProd.units[0]?.id ??
                "",
              qty: "1",
            },
          ]
        : [],
    );
    setError(null);
    setCreateOpen(true);
  }

  function addDraftRow() {
    const firstProd = products[0];
    if (!firstProd) return;
    setDraftItems((prev) => [
      ...prev,
      {
        productId: firstProd.id,
        productUnitId:
          firstProd.units.find((u) => u.isBaseUnit)?.id ??
          firstProd.units[0]?.id ??
          "",
        qty: "1",
      },
    ]);
  }

  async function handleDispatchSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetStoreId,
          notes: dispatchNotes.trim() || null,
          items: draftItems.map((row) => ({
            productId: row.productId,
            productUnitId: row.productUnitId || null,
            qty: row.qty,
          })),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal membuat dokumen transfer stok.",
        );
        return;
      }
      setCreateOpen(false);
      setSuccessMsg(json.message);
      await fetchTransfers(direction, statusFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  function openReceiveModal(doc: StockTransferDTO) {
    const map: Record<
      string,
      { receivedQty: string; discrepancyNotes: string }
    > = {};
    for (const item of doc.items) {
      map[item.id] = {
        receivedQty: formatQty(item.sentQty).replace(/\./g, ""),
        discrepancyNotes: "",
      };
    }
    setReceiveInputs(map);
    setReceiveNotes("");
    setError(null);
    setReceivingDoc(doc);
  }

  async function handleReceiveSubmit(e: FormEvent) {
    e.preventDefault();
    if (!receivingDoc) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/transfers/${receivingDoc.id}/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: receiveNotes.trim() || null,
          items: receivingDoc.items.map((item) => ({
            transferItemId: item.id,
            receivedQty: receiveInputs[item.id]?.receivedQty ?? "0",
            discrepancyNotes:
              receiveInputs[item.id]?.discrepancyNotes?.trim() || null,
          })),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal mengonfirmasi penerimaan barang.",
        );
        return;
      }
      setReceivingDoc(null);
      setSuccessMsg(json.message);
      await fetchTransfers(direction, statusFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelSubmit(e: FormEvent) {
    e.preventDefault();
    if (!cancellingDoc) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/transfers/${cancellingDoc.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal membatalkan transfer.",
        );
        return;
      }
      setCancellingDoc(null);
      setCancelReason("");
      setSuccessMsg(json.message);
      await fetchTransfers(direction, statusFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat data transfer stok antar cabang..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Transfer Cabang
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
              Akses Transfer Cabang Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Fitur transfer stok 2 tahap hanya dapat diakses oleh Pemilik,
              Admin, atau Petugas Gudang.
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
              Transfer Cabang
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Pengiriman stok antar cabang dengan konfirmasi penerimaan barang.
            </p>
          </div>

          <button
            type="button"
            disabled={otherStores.length === 0}
            onClick={openCreateModal}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Kirim Stok</span>
          </button>
        </section>

        {otherStores.length === 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
            Tambahkan minimal 1 cabang lain pada menu Pengaturan agar dapat
            mengirim stok antar cabang.
          </div>
        )}

        {/* Filter Bar */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid grid-cols-3 gap-1.5 sm:inline-flex">
              {(
                [
                  { id: "ALL", label: "Semua" },
                  { id: "INCOMING", label: "Masuk" },
                  { id: "OUTGOING", label: "Keluar" },
                ] as const
              ).map((dir) => (
                <button
                  key={dir.id}
                  type="button"
                  onClick={() => {
                    setDirection(dir.id);
                    fetchTransfers(dir.id, statusFilter, search);
                  }}
                  aria-pressed={direction === dir.id}
                  className={`min-h-10 rounded-xl border px-3.5 text-xs font-bold transition ${
                    direction === dir.id
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-2xs"
                      : "border-slate-200 bg-surface-muted text-slate-700 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900"
                  }`}
                >
                  {dir.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchTransfers(direction, statusFilter, search);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <select
                aria-label="Filter status transfer"
                value={statusFilter}
                onChange={(e) => {
                  const nextStatus = e.target.value as StatusFilter;
                  setStatusFilter(nextStatus);
                  fetchTransfers(direction, nextStatus, search);
                }}
                className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
              >
                <option value="ALL">Semua Status</option>
                <option value="IN_TRANSIT">Dalam Perjalanan</option>
                <option value="RECEIVED">Diterima Penuh</option>
                <option value="PARTIAL_RECEIVED">Diterima Sebagian</option>
                <option value="CANCELLED">Dibatalkan</option>
              </select>

              <div className="relative flex-1 sm:w-56 sm:flex-none">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  aria-label="Cari dokumen transfer"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="No. surat jalan / cabang..."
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
          </div>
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

        {/* Daftar Dokumen Transfer */}
        <section className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs">
          {loading ? (
            <div className="py-12 text-center text-xs font-semibold text-slate-600">
              Memuat riwayat transfer stok...
            </div>
          ) : transfers.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <ArrowLeftRight className="mx-auto h-9 w-9 text-slate-400" />
              <div className="mt-2 text-sm font-extrabold text-slate-800">
                Belum Ada Dokumen Transfer
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Klik tombol Kirim Stok untuk membuat pengiriman barang ke cabang
                lain.
              </p>
            </div>
          ) : (
            <>
              {/* Kartu HP/Tablet */}
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:hidden">
                {transfers.map((trf) => {
                  const badge = STATUS_META[trf.status];
                  const canReceive =
                    trf.status === "IN_TRANSIT" &&
                    trf.targetStoreId === auth.store.id;
                  const canCancel =
                    trf.status === "IN_TRANSIT" &&
                    (isManager || trf.sourceStoreId === auth.store.id);

                  return (
                    <article
                      key={trf.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5 text-xs"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono font-extrabold text-slate-900">
                            {trf.transferNumber}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-800">
                          [{trf.sourceStoreCode}] {trf.sourceStoreName} &rarr; [
                          {trf.targetStoreCode}] {trf.targetStoreName}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>
                            {trf.itemCount} item ·{" "}
                            {formatRupiah(trf.totalEstimatedValue)}
                          </span>
                          <span className="font-mono">
                            {trf.dispatchedAtJakarta}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200 pt-2.5">
                        <button
                          type="button"
                          onClick={() => setActiveDoc(trf)}
                          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Surat Jalan
                        </button>
                        {canReceive && (
                          <button
                            type="button"
                            onClick={() => openReceiveModal(trf)}
                            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-pine px-2.5 text-[11px] font-bold text-white hover:bg-pine-deep"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            Terima Barang
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingDoc(trf);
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
                      <th className="px-4 py-3">No. Surat Jalan</th>
                      <th className="px-4 py-3">Rute Cabang</th>
                      <th className="px-4 py-3">Pengirim / Waktu</th>
                      <th className="px-4 py-3 text-right">Item &amp; Nilai</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transfers.map((trf) => {
                      const badge = STATUS_META[trf.status];
                      const canReceive =
                        trf.status === "IN_TRANSIT" &&
                        trf.targetStoreId === auth.store.id;
                      const canCancel =
                        trf.status === "IN_TRANSIT" &&
                        (isManager || trf.sourceStoreId === auth.store.id);

                      return (
                        <tr key={trf.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3">
                            <div className="font-mono font-extrabold text-slate-900">
                              {trf.transferNumber}
                            </div>
                            {trf.notes && (
                              <div className="max-w-48 truncate text-[11px] text-slate-500">
                                {trf.notes}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-800">
                              [{trf.sourceStoreCode}] &rarr; [
                              {trf.targetStoreCode}]
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {trf.sourceStoreName} ke {trf.targetStoreName}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <div className="font-semibold">
                              {trf.dispatchedByName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {trf.dispatchedAtJakarta}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="font-extrabold tabular-nums text-slate-900">
                              {formatRupiah(trf.totalEstimatedValue)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {trf.itemCount} produk
                            </div>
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
                                onClick={() => setActiveDoc(trf)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                              >
                                <Printer className="h-3.5 w-3.5" />
                                Surat Jalan
                              </button>
                              {canReceive && (
                                <button
                                  type="button"
                                  onClick={() => openReceiveModal(trf)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-pine px-2.5 text-[11px] font-bold text-white hover:bg-pine-deep"
                                >
                                  <PackageCheck className="h-3.5 w-3.5" />
                                  Terima
                                </button>
                              )}
                              {canCancel && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancellingDoc(trf);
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

      {/* Modal Kirim Stok Baru */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-transfer-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4 print:hidden"
        >
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2
                id="create-transfer-title"
                className="font-display text-base font-extrabold text-ink"
              >
                Kirim Stok ke Cabang Lain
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
              onSubmit={handleDispatchSubmit}
              className="space-y-4 overflow-y-auto p-5 text-xs"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Cabang Asal
                  </label>
                  <div className="flex min-h-10 items-center rounded-xl border border-slate-200 bg-surface-muted px-3 font-bold text-slate-700">
                    [{auth.store.code}] {auth.store.name}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Cabang Tujuan *
                  </label>
                  <select
                    required
                    value={targetStoreId}
                    onChange={(e) => setTargetStoreId(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-900"
                  >
                    {otherStores.map((st) => (
                      <option key={st.id} value={st.id}>
                        [{st.code}] {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    Daftar Barang Dikirim
                  </span>
                  <button
                    type="button"
                    onClick={addDraftRow}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-pine-tint px-3 font-bold text-pine hover:bg-emerald-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </button>
                </div>

                {draftItems.map((row, idx) => {
                  const selectedProduct = products.find(
                    (p) => p.id === row.productId,
                  );
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-surface-muted/60 p-2.5"
                    >
                      <select
                        aria-label="Produk"
                        value={row.productId}
                        onChange={(e) => {
                          const nextProd = products.find(
                            (p) => p.id === e.target.value,
                          );
                          const defaultUnit =
                            nextProd?.units.find((u) => u.isBaseUnit)?.id ??
                            nextProd?.units[0]?.id ??
                            "";
                          setDraftItems((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    productId: e.target.value,
                                    productUnitId: defaultUnit,
                                  }
                                : item,
                            ),
                          );
                        }}
                        className="col-span-12 min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-semibold text-slate-900 sm:col-span-6"
                      >
                        {products.map((p) => {
                          const avail = Math.max(
                            0,
                            (Number(p.stockBalance?.qtyOnHand ?? 0) || 0) -
                              (Number(p.stockBalance?.reservedQty ?? 0) || 0),
                          );
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name} (Stok: {formatQty(String(avail))}{" "}
                              {p.baseUnit})
                            </option>
                          );
                        })}
                      </select>

                      <select
                        aria-label="Satuan"
                        value={row.productUnitId}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, productUnitId: e.target.value }
                                : item,
                            ),
                          )
                        }
                        className="col-span-6 min-h-9 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-800 sm:col-span-3"
                      >
                        {(selectedProduct?.units ?? []).map((u) => (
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
                        aria-label="Kuantitas kirim"
                        value={row.qty}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, qty: e.target.value } : item,
                            ),
                          )
                        }
                        className="col-span-4 min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-right font-bold tabular-nums text-slate-900 sm:col-span-2"
                      />

                      <button
                        type="button"
                        disabled={draftItems.length <= 1}
                        aria-label="Hapus baris"
                        onClick={() =>
                          setDraftItems((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="col-span-2 flex min-h-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-30 sm:col-span-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Catatan Pengiriman (Sopir / No. Kendaraan)
                </label>
                <input
                  type="text"
                  value={dispatchNotes}
                  onChange={(e) => setDispatchNotes(e.target.value)}
                  placeholder="Contoh: Diantar mobil box B 1234 XY"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                />
              </div>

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
                  disabled={submitting || draftItems.length === 0}
                  className="min-h-10 rounded-xl bg-copper px-5 font-bold text-white hover:bg-copper-hover disabled:opacity-50"
                >
                  {submitting ? "Memproses..." : "Kirim & Potong Stok Asal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Terima Barang */}
      {receivingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receive-transfer-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4 print:hidden"
        >
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2
                  id="receive-transfer-title"
                  className="font-display text-base font-extrabold text-ink"
                >
                  Konfirmasi Penerimaan Barang
                </h2>
                <p className="font-mono text-[11px] text-slate-600">
                  {receivingDoc.transferNumber} · Dari [
                  {receivingDoc.sourceStoreCode}] {receivingDoc.sourceStoreName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setReceivingDoc(null)}
                className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleReceiveSubmit}
              className="space-y-3 overflow-y-auto p-5 text-xs"
            >
              <div className="space-y-2.5">
                {receivingDoc.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-surface-muted/60 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">
                          {item.productNameSnapshot}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {item.skuSnapshot} · Dikirim:{" "}
                          <strong>
                            {formatQty(item.sentQty)} {item.unitNameSnapshot}
                          </strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-bold text-slate-600">
                          Diterima:
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max={Number(item.sentQty)}
                          required
                          value={receiveInputs[item.id]?.receivedQty ?? "0"}
                          onChange={(e) =>
                            setReceiveInputs((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...prev[item.id],
                                receivedQty: e.target.value,
                              },
                            }))
                          }
                          className="min-h-9 w-24 rounded-lg border border-slate-300 bg-white px-2.5 text-right font-bold tabular-nums text-slate-900"
                        />
                        <span className="font-semibold text-slate-600">
                          {item.unitNameSnapshot}
                        </span>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={receiveInputs[item.id]?.discrepancyNotes ?? ""}
                      onChange={(e) =>
                        setReceiveInputs((prev) => ({
                          ...prev,
                          [item.id]: {
                            ...prev[item.id],
                            discrepancyNotes: e.target.value,
                          },
                        }))
                      }
                      placeholder="Catatan selisih/kerusakan (isi jika kurang)"
                      className="mt-2 min-h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] text-slate-800"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Catatan Penerimaan (Opsional)
                </label>
                <input
                  type="text"
                  value={receiveNotes}
                  onChange={(e) => setReceiveNotes(e.target.value)}
                  placeholder="Contoh: Diterima dalam kondisi baik"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setReceivingDoc(null)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-10 rounded-xl bg-pine px-5 font-bold text-white hover:bg-pine-deep disabled:opacity-50"
                >
                  {submitting ? "Memproses..." : "Konfirmasi & Masuk Stok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Batalkan Transfer */}
      {cancellingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print:hidden"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h2 className="font-display text-base font-extrabold text-ink">
              Batalkan Transfer {cancellingDoc.transferNumber}?
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Stok barang yang sedang dalam perjalanan akan otomatis dikembalikan
              ke cabang asal.
            </p>
            <form onSubmit={handleCancelSubmit} className="mt-4 space-y-3">
              <input
                type="text"
                required
                minLength={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Alasan pembatalan (min. 3 karakter)"
                className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancellingDoc(null)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-10 rounded-xl bg-red-700 px-4 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {submitting ? "Membatalkan..." : "Ya, Batalkan Transfer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal & Tampilan Cetak Surat Jalan */}
      {activeDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print:static print:bg-white print:p-0"
        >
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl print:max-h-none print:rounded-none print:border-none print:shadow-none">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 print:hidden">
              <h2 className="font-display text-base font-extrabold text-ink">
                Surat Jalan Transfer Stok
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-pine px-3.5 text-xs font-bold text-white hover:bg-pine-deep"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak Surat Jalan
                </button>
                <button
                  type="button"
                  aria-label="Tutup surat jalan"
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
                    SURAT JALAN PENGIRIMAN ANTAR CABANG
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-extrabold">
                    {activeDoc.transferNumber}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {activeDoc.dispatchedAtJakarta}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Dari Cabang Asal
                  </div>
                  <div className="font-bold">
                    [{activeDoc.sourceStoreCode}] {activeDoc.sourceStoreName}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Pengirim: {activeDoc.dispatchedByName}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Ke Cabang Tujuan
                  </div>
                  <div className="font-bold">
                    [{activeDoc.targetStoreCode}] {activeDoc.targetStoreName}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Penerima: {activeDoc.receivedByName ?? "Menunggu konfirmasi"}
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-left text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2.5 py-2">SKU</th>
                    <th className="border border-slate-300 px-2.5 py-2">
                      Nama Produk
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">
                      Dikirim
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right">
                      Diterima
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2">
                      Catatan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeDoc.items.map((item) => (
                    <tr key={item.id}>
                      <td className="border border-slate-300 px-2.5 py-2 font-mono">
                        {item.skuSnapshot}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 font-semibold">
                        {item.productNameSnapshot}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right tabular-nums">
                        {formatQty(item.sentQty)} {item.unitNameSnapshot}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-right tabular-nums">
                        {activeDoc.status === "IN_TRANSIT"
                          ? "-"
                          : `${formatQty(item.receivedQty)} ${item.unitNameSnapshot}`}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-2 text-[11px]">
                        {item.discrepancyNotes ?? "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {activeDoc.notes && (
                <div className="text-[11px] text-slate-700">
                  <strong>Catatan:</strong> {activeDoc.notes}
                </div>
              )}

              <div className="grid grid-cols-2 gap-8 pt-6 text-center text-[11px]">
                <div>
                  <div>Diserahkan Oleh,</div>
                  <div className="mt-12 border-t border-slate-400 pt-1 font-bold">
                    {activeDoc.dispatchedByName}
                  </div>
                </div>
                <div>
                  <div>Diterima Oleh,</div>
                  <div className="mt-12 border-t border-slate-400 pt-1 font-bold">
                    {activeDoc.receivedByName ?? "( .......................... )"}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
