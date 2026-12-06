"use client";

import {
  AlertTriangle,
  Banknote,
  Boxes,
  Calendar,
  CreditCard,
  FileSpreadsheet,
  Globe,
  Lock,
  Package,
  QrCode,
  Receipt,
  Store,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { ReceiptModal } from "@/components/pos/ReceiptModal";
import { InventoryValuationPanel } from "@/components/reports/InventoryValuationPanel";
import type { VerifiedAuthContext } from "@/types/auth";
import type { SaleDTO } from "@/types/pos";
import type {
  DeadStockDaysOption,
  InventoryReportDTO,
  ReportScope,
  SalesReportDTO,
} from "@/types/report";

type ReportMode = "sales" | "inventory";
type DetailTab = "products" | "cashiers" | "transactions";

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

function getJakartaDateOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${day}`;
}

function getJakartaFirstDayOfMonth(): string {
  const today = getJakartaDateOffset(0);
  return `${today.slice(0, 8)}01`;
}

const PAYMENT_STYLE: Record<
  string,
  { label: string; barColor: string; icon: typeof Banknote }
> = {
  CASH: { label: "Tunai", barColor: "bg-emerald-500", icon: Banknote },
  QRIS: { label: "QRIS", barColor: "bg-blue-500", icon: QrCode },
  TRANSFER: {
    label: "Transfer Bank",
    barColor: "bg-indigo-500",
    icon: CreditCard,
  },
};

export default function ReportsPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [startDate, setStartDate] = useState(() => getJakartaDateOffset(6));
  const [endDate, setEndDate] = useState(() => getJakartaDateOffset(0));
  const [activePreset, setActivePreset] = useState<
    "TODAY" | "7D" | "30D" | "MONTH" | "CUSTOM"
  >("7D");
  const [scope, setScope] = useState<ReportScope>("CURRENT_STORE");
  const [reportMode, setReportMode] = useState<ReportMode>("sales");
  const [deadStockDays, setDeadStockDays] = useState<DeadStockDaysOption>(30);

  const [report, setReport] = useState<SalesReportDTO | null>(null);
  const [inventoryReport, setInventoryReport] =
    useState<InventoryReportDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("products");
  const reportAbortRef = useRef<AbortController | null>(null);
  const inventoryAbortRef = useRef<AbortController | null>(null);

  // Modal Struk Detail
  const [activeReceipt, setActiveReceipt] = useState<SaleDTO | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);

  const fetchReport = useCallback(
    async (nextStart: string, nextEnd: string, nextScope: ReportScope) => {
      reportAbortRef.current?.abort();
      const controller = new AbortController();
      reportAbortRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          startDate: nextStart,
          endDate: nextEnd,
          scope: nextScope,
        });
        const repRes = await fetch(`/api/reports/sales?${qs.toString()}`, {
          signal: controller.signal,
        });

        if (repRes.status === 401) {
          router.push("/login");
          return;
        }

        const repJson = await repRes.json().catch(() => null);
        if (!repRes.ok || !repJson?.success) {
          setError(
            repJson?.issues?.[0]?.message ??
              repJson?.message ??
              "Gagal memuat laporan penjualan.",
          );
          return;
        }

        setReport(repJson.data);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          return;
        }
        setError("Gagal terhubung ke server.");
      } finally {
        if (reportAbortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [router],
  );

  const fetchInventoryReport = useCallback(
    async (nextScope: ReportScope, nextDays: DeadStockDaysOption) => {
      inventoryAbortRef.current?.abort();
      const controller = new AbortController();
      inventoryAbortRef.current = controller;

      setInventoryLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          scope: nextScope,
          deadStockDays: String(nextDays),
        });
        const res = await fetch(`/api/reports/inventory?${qs.toString()}`, {
          signal: controller.signal,
        });

        if (res.status === 401) {
          router.push("/login");
          return;
        }

        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setError(
            json?.issues?.[0]?.message ??
              json?.message ??
              "Gagal memuat laporan valuasi persediaan.",
          );
          return;
        }

        setInventoryReport(json.data);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          return;
        }
        setError("Gagal terhubung ke server.");
      } finally {
        if (inventoryAbortRef.current === controller) {
          setInventoryLoading(false);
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
        setLoading(false);
        return;
      }

      const verifiedAuth = meJson.data as VerifiedAuthContext;
      setAuth(verifiedAuth);

      if (verifiedAuth.role !== "OWNER" && verifiedAuth.role !== "ADMIN") {
        setLoading(false);
        return;
      }

      await fetchReport(startDate, endDate, scope);
    } catch {
      setAuthError(
        "Gagal terhubung ke server. Periksa koneksi jaringan Anda lalu coba lagi.",
      );
      setLoading(false);
    }
  }, [router, fetchReport]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadInitial();
    return () => {
      reportAbortRef.current?.abort();
      inventoryAbortRef.current?.abort();
    };
  }, [loadInitial]);

  function handleSwitchMode(nextMode: ReportMode) {
    setReportMode(nextMode);
    setError(null);
    if (nextMode === "inventory" && !inventoryReport && !inventoryLoading) {
      fetchInventoryReport(scope, deadStockDays);
    }
  }

  function applyPreset(preset: "TODAY" | "7D" | "30D" | "MONTH") {
    const today = getJakartaDateOffset(0);
    let nextStart = today;
    if (preset === "7D") nextStart = getJakartaDateOffset(6);
    if (preset === "30D") nextStart = getJakartaDateOffset(29);
    if (preset === "MONTH") nextStart = getJakartaFirstDayOfMonth();

    setActivePreset(preset);
    setStartDate(nextStart);
    setEndDate(today);
    fetchReport(nextStart, today, scope);
  }

  async function handleExportExcel() {
    setError(null);
    setExporting(true);
    try {
      const endpoint =
        reportMode === "inventory"
          ? `/api/reports/inventory/export?${new URLSearchParams({
              scope,
              deadStockDays: String(deadStockDays),
            }).toString()}`
          : `/api/reports/sales/export?${new URLSearchParams({
              startDate,
              endDate,
              scope,
            }).toString()}`;
      const res = await fetch(endpoint);
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setError(errJson?.message ?? "Gagal mengunduh file Excel (.xlsx).");
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] ??
        (reportMode === "inventory"
          ? "Laporan-Persediaan.xlsx"
          : `Laporan-Penjualan-${startDate}-sd-${endDate}.xlsx`);

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Gagal terhubung ke server saat mengunduh Excel.");
    } finally {
      setExporting(false);
    }
  }

  async function handleViewReceipt(saleId: string) {
    setError(null);
    setLoadingReceiptId(saleId);
    try {
      const res = await fetch(`/api/sales/${saleId}`);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.message ?? "Gagal memuat detail struk transaksi.");
        return;
      }
      setActiveReceipt(json.data);
    } catch {
      setError("Gagal terhubung ke server saat memuat detail struk transaksi.");
    } finally {
      setLoadingReceiptId(null);
    }
  }

  const maxDailyRevenue = useMemo(() => {
    if (!report || report.dailySeries.length === 0) return 0;
    return Math.max(
      ...report.dailySeries.map((d) => Number(d.revenue) || 0),
      1,
    );
  }, [report]);

  if (loading && !auth) {
    return (
      <PageSkeleton label="Menyiapkan laporan penjualan dan estimasi laba..." />
    );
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
            Gagal Memuat Halaman Laporan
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

  const isManager = auth.role === "OWNER" || auth.role === "ADMIN";
  if (!isManager) {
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
              Akses Laporan Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Laporan omzet, estimasi laba kotor (HPP), dan ekspor Excel hanya
              dapat diakses oleh <strong>OWNER</strong> atau{" "}
              <strong>ADMIN</strong>.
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

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6"
      >
        {/* Header Kompak */}
        <section className="ledger-divider flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Laporan
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Omzet, estimasi laba kotor, valuasi persediaan, dan ekspor Excel.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-canvas-border bg-white p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => handleSwitchMode("sales")}
                aria-pressed={reportMode === "sales"}
                className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  reportMode === "sales"
                    ? "bg-pine text-white shadow-2xs"
                    : "text-slate-700 hover:bg-surface-muted hover:text-ink"
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Penjualan</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode("inventory")}
                aria-pressed={reportMode === "inventory"}
                className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  reportMode === "inventory"
                    ? "bg-pine text-white shadow-2xs"
                    : "text-slate-700 hover:bg-surface-muted hover:text-ink"
                }`}
              >
                <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Persediaan</span>
              </button>
            </div>

            <button
              type="button"
              disabled={
                exporting ||
                (reportMode === "sales" ? loading : inventoryLoading)
              }
              onClick={handleExportExcel}
              className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] disabled:opacity-50 sm:w-auto"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>
                {exporting ? "Menyiapkan Excel..." : "Unduh Excel"}
              </span>
            </button>
          </div>
        </section>

        {/* Banner Error */}
        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {reportMode === "inventory" ? (
          <InventoryValuationPanel
            storeCode={auth.store.code}
            scope={scope}
            deadStockDays={deadStockDays}
            report={inventoryReport}
            loading={inventoryLoading}
            onChangeScope={(nextScope) => {
              setScope(nextScope);
              fetchInventoryReport(nextScope, deadStockDays);
            }}
            onChangeDeadStockDays={(nextDays) => {
              setDeadStockDays(nextDays);
              fetchInventoryReport(scope, nextDays);
            }}
            onRefresh={() => fetchInventoryReport(scope, deadStockDays)}
          />
        ) : (
          <>
        {/* Filter Periode & Cakupan Cabang */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-3.5 xl:flex-row xl:items-end xl:justify-between">
            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
              {(
                [
                  { id: "TODAY", label: "Hari Ini" },
                  { id: "7D", label: "7 Hari Terakhir" },
                  { id: "30D", label: "30 Hari Terakhir" },
                  { id: "MONTH", label: "Bulan Ini" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  aria-pressed={activePreset === preset.id}
                  className={`min-h-10 rounded-xl border px-3 text-xs font-bold transition ${
                    activePreset === preset.id
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-2xs"
                      : "border-slate-200 bg-surface-muted text-slate-700 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchReport(startDate, endDate, scope);
              }}
              className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-end"
            >
              <div className="min-w-0">
                <label
                  htmlFor="report-start-date"
                  className="mb-1 block text-[11px] font-bold text-slate-600"
                >
                  Dari Tanggal (WIB)
                </label>
                <div className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <input
                    id="report-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setActivePreset("CUSTOM");
                    }}
                    className="w-full min-w-0 bg-transparent text-xs font-bold text-slate-800 outline-none"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="report-end-date"
                  className="mb-1 block text-[11px] font-bold text-slate-600"
                >
                  Sampai Tanggal (WIB)
                </label>
                <div className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <input
                    id="report-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setActivePreset("CUSTOM");
                    }}
                    className="w-full min-w-0 bg-transparent text-xs font-bold text-slate-800 outline-none"
                  />
                </div>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label
                  htmlFor="report-scope"
                  className="mb-1 block text-[11px] font-bold text-slate-600"
                >
                  Cakupan Cabang
                </label>
                <select
                  id="report-scope"
                  value={scope}
                  onChange={(e) => {
                    const nextScope = e.target.value as ReportScope;
                    setScope(nextScope);
                    fetchReport(startDate, endDate, nextScope);
                  }}
                  className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 sm:w-auto"
                >
                  <option value="CURRENT_STORE">
                    Cabang Aktif ([{auth.store.code}])
                  </option>
                  <option value="ALL_STORES">Semua Cabang (Gabungan)</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="col-span-2 min-h-11 rounded-xl bg-emerald-900 px-4 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50 sm:col-span-1 sm:min-h-10"
              >
                {loading ? "Memuat..." : "Terapkan"}
              </button>
            </form>
          </div>
        </section>

        {report && (
          <>
            {/* 4 KPI Cards (Kartu Omzet Bersih sebagai Panel Fokus Gelap Deep Pine) */}
            <section className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
              <div className="ledger-enter min-w-0 rounded-2xl bg-pine p-4 text-white shadow-sm sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#d8ede4]">
                    Omzet Bersih
                  </span>
                  <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper text-white sm:flex sm:h-10 sm:w-10">
                    <Wallet className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <div className="font-display mt-2 truncate text-lg font-extrabold tabular-nums text-white sm:mt-3 sm:text-2xl">
                  {formatRupiah(report.summary.netRevenue)}
                </div>
                <p className="mt-1 truncate text-[11px] text-[#a9d5c4] sm:text-xs">
                  Diskon: {formatRupiah(report.summary.totalDiscounts)}
                  {Number(report.summary.returnsTotal ?? 0) > 0 &&
                    ` | Retur: -${formatRupiah(report.summary.returnsTotal ?? "0")}`}
                  {Number(report.summary.taxTotal ?? 0) > 0 &&
                    ` | PPN: ${formatRupiah(report.summary.taxTotal ?? "0")}`}
                  {Number(report.summary.deliveryFeeTotal ?? 0) > 0 &&
                    ` | Ongkir: ${formatRupiah(report.summary.deliveryFeeTotal ?? "0")}`}
                </p>
              </div>

              <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink-muted">
                    Estimasi Laba Kotor
                  </span>
                  <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pine-tint text-pine sm:flex sm:h-10 sm:w-10">
                    <TrendingUp className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-1.5 sm:mt-3 sm:gap-2">
                  <span className="font-display truncate text-lg font-extrabold tabular-nums text-ink sm:text-2xl">
                    {formatRupiah(report.summary.grossProfit)}
                  </span>
                  <span className="rounded-md bg-pine-tint px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-pine sm:px-2 sm:text-[11px]">
                    {report.summary.grossMarginPct}%
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-ink-muted sm:text-xs">
                  Omzet bersih dikurangi HPP
                </p>
              </div>

              <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink-muted">
                    Estimasi HPP (Modal)
                  </span>
                  <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-pine sm:flex sm:h-10 sm:w-10">
                    <Package className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <div className="font-display mt-2 truncate text-lg font-extrabold tabular-nums text-ink sm:mt-3 sm:text-2xl">
                  {formatRupiah(report.summary.estimatedCogs)}
                </div>
                <p className="mt-1 text-[11px] text-ink-muted sm:text-xs">
                  Snapshot modal saat jual
                </p>
              </div>

              <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink-muted">
                    Transaksi Selesai
                  </span>
                  <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper-tint text-copper-ink sm:flex sm:h-10 sm:w-10">
                    <Receipt className="h-5 w-5" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-baseline gap-1.5 sm:mt-3 sm:gap-2">
                  <span className="font-display text-lg font-extrabold tabular-nums text-ink sm:text-2xl">
                    {report.summary.completedTransactions}
                  </span>
                  {report.summary.voidedTransactions > 0 && (
                    <span className="text-[11px] font-bold text-red-700 sm:text-xs">
                      ({report.summary.voidedTransactions} void)
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate text-[11px] text-ink-muted sm:text-xs">
                  Rata-rata {formatRupiah(report.summary.averageOrderValue)}
                </p>
              </div>
            </section>

            {/* Grafik Tren Harian + Metode Pembayaran */}
            <section className="grid gap-4 sm:gap-5 lg:grid-cols-12">
              {/* Tren Harian */}
              <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-extrabold text-ink">
                      Pergerakan Omzet vs Laba Kotor per Hari
                    </h2>
                    <p className="font-mono text-[11px] text-ink-muted">
                      {report.meta.storeName} · {report.meta.startDate} s/d{" "}
                      {report.meta.endDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-bold">
                    <span className="flex items-center gap-1.5 text-ink">
                      <span className="h-2.5 w-2.5 rounded-xs bg-pine" />
                      Omzet
                    </span>
                    <span className="flex items-center gap-1.5 text-ink">
                      <span className="h-2.5 w-2.5 rounded-xs bg-copper" />
                      Laba
                    </span>
                  </div>
                </div>

                {report.dailySeries.length === 0 ||
                report.summary.completedTransactions === 0 ? (
                  <div className="mt-6 rounded-xl border border-dashed border-slate-200 py-14 text-center text-xs font-semibold text-slate-600">
                    Belum ada transaksi selesai pada periode ini.
                  </div>
                ) : (
                  <div className="mt-5 overflow-x-auto pb-2">
                    <div
                      className="flex h-52 items-end gap-2"
                      style={{
                        minWidth: `${Math.max(report.dailySeries.length * 42, 300)}px`,
                      }}
                    >
                      {report.dailySeries.map((day) => {
                        const rev = Number(day.revenue);
                        const prof = Math.max(0, Number(day.profit));
                        const revPct = Math.round((rev / maxDailyRevenue) * 100);
                        const profPct = Math.round(
                          (prof / maxDailyRevenue) * 100,
                        );
                        return (
                          <div
                            key={day.date}
                            title={`${day.dateLabel}\nTransaksi: ${day.transactions}\nOmzet: ${formatRupiah(day.revenue)}\nLaba: ${formatRupiah(day.profit)} (${day.marginPct}%)`}
                            className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                          >
                            <div className="flex h-full w-full items-end justify-center gap-1">
                              <div
                                className="w-3.5 rounded-t-md bg-pine transition-all group-hover:bg-pine-deep"
                                style={{
                                  height: `${rev > 0 ? Math.max(revPct, 4) : 2}%`,
                                }}
                              />
                              <div
                                className="w-2.5 rounded-t-md bg-copper transition-all group-hover:bg-copper-hover"
                                style={{
                                  height: `${prof > 0 ? Math.max(profPct, 3) : 0}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] font-semibold text-slate-600">
                              {day.dateLabel.slice(0, 5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Metode Pembayaran */}
              <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5 lg:col-span-4">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Rincian Metode Pembayaran
                </h2>
                <p className="text-xs text-slate-600">
                  Proporsi penerimaan bersih transaksi selesai
                </p>

                <div className="mt-4 space-y-4 sm:mt-5">
                  {report.paymentBreakdown.map((item) => {
                    const meta = PAYMENT_STYLE[item.method] ?? {
                      label: item.method,
                      barColor: "bg-slate-500",
                      icon: Banknote,
                    };
                    const Icon = meta.icon;
                    return (
                      <div key={item.method} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-2 font-bold text-slate-800">
                            <Icon className="h-4 w-4 text-slate-600" />
                            {meta.label}
                          </span>
                          <span className="font-extrabold tabular-nums text-slate-900">
                            {formatRupiah(item.totalAmount)}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${meta.barColor}`}
                            style={{
                              width: `${Math.max(0, Math.min(100, Number(item.percentage) || 0))}%`,
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-600">
                          <span>
                            {item.transactionCount} struk
                            {Number(item.refundAmount ?? 0) > 0 &&
                              ` (Retur: -${formatRupiah(item.refundAmount ?? "0")})`}
                          </span>
                          <span className="font-bold">{item.percentage}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Perbandingan Kanal: Kasir (POS) vs Pesanan Online */}
            {report.channelBreakdown && report.channelBreakdown.length > 0 && (
              <section className="grid gap-3 sm:grid-cols-2">
                {report.channelBreakdown.map((ch) => {
                  const isOnline = ch.channel === "ONLINE";
                  const Icon = isOnline ? Globe : Store;
                  return (
                    <div
                      key={ch.channel}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                            isOnline
                              ? "bg-copper-tint text-copper-ink"
                              : "bg-pine-tint text-pine"
                          }`}
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="text-xs font-extrabold text-ink">
                              {isOnline ? "Pesanan Online" : "Kasir (POS)"}
                            </h2>
                            <span className="rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink-muted">
                              {ch.revenuePct}%
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-ink-muted">
                            {ch.transactionCount} transaksi · Laba{" "}
                            {formatRupiah(ch.grossProfit)} ({ch.marginPct}%)
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-display text-base font-extrabold tabular-nums text-ink sm:text-lg">
                          {formatRupiah(ch.netRevenue)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {/* Tab Analitik Detail */}
            <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
              <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="grid grid-cols-1 gap-1.5 rounded-xl bg-surface-muted p-1 sm:grid-cols-3 lg:inline-flex lg:flex-wrap">
                  {(
                    [
                      {
                        id: "products",
                        label: `Produk Terlaris (${report.topProducts.length})`,
                        icon: Package,
                      },
                      {
                        id: "cashiers",
                        label: `Performa Kasir (${report.cashierPerformance.length})`,
                        icon: Users,
                      },
                      {
                        id: "transactions",
                        label:
                          report.transactionsTruncated &&
                          report.transactionsTotal
                            ? `Detail Transaksi (${report.transactions.length}/${report.transactionsTotal})`
                            : `Detail Transaksi (${report.transactions.length})`,
                        icon: Receipt,
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = detailTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDetailTab(tab.id)}
                        aria-pressed={active}
                        className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
                          active
                            ? "bg-white text-emerald-800 shadow-xs"
                            : "text-slate-700 hover:bg-white/70 hover:text-slate-900"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <span className="text-[11px] text-slate-600">
                  Semua tab ini turut disertakan sebagai worksheet terpisah pada
                  ekspor Excel (<code>.xlsx</code>).
                </span>
              </div>

              {/* TAB PRODUK TERLARIS */}
              {detailTab === "products" && (
                <>
                  {report.topProducts.length === 0 ? (
                    <div className="py-10 text-center text-xs font-semibold text-slate-600">
                      Belum ada data penjualan produk pada periode ini.
                    </div>
                  ) : (
                    <>
                      {/* Kartu Mobile/Tablet (< lg) */}
                      <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                        {report.topProducts.map((p, idx) => (
                          <article
                            key={p.productId}
                            className="min-w-0 rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-2">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-[11px] font-extrabold text-emerald-900">
                                  #{idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <h3 className="text-xs font-extrabold leading-snug text-slate-900">
                                    {p.name}
                                  </h3>
                                  <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                                    {p.sku} · {p.transactionsCount} struk
                                  </div>
                                </div>
                              </div>
                              <span className="shrink-0 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-900">
                                {p.marginPct}%
                              </span>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-600">
                                  Terjual
                                </div>
                                <div className="mt-0.5 font-bold tabular-nums text-slate-900">
                                  {formatQty(p.qtyBaseSold)} {p.baseUnit}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-600">
                                  Omzet
                                </div>
                                <div className="mt-0.5 font-extrabold tabular-nums text-slate-900">
                                  {formatRupiah(p.revenue)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-600">
                                  Est. HPP
                                </div>
                                <div className="mt-0.5 font-semibold tabular-nums text-slate-700">
                                  {formatRupiah(p.cogs)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-600">
                                  Est. Laba
                                </div>
                                <div className="mt-0.5 font-extrabold tabular-nums text-emerald-800">
                                  {formatRupiah(p.profit)}
                                </div>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>

                      {/* Tabel Desktop (lg+) */}
                      <div className="hidden overflow-x-auto lg:block">
                        <table className="w-full min-w-190 border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-canvas-border bg-surface-muted text-xs font-bold text-ink">
                              <th className="px-3 py-2.5">#</th>
                              <th className="px-3 py-2.5">Produk</th>
                              <th className="px-3 py-2.5 text-right">
                                Terjual (Dasar)
                              </th>
                              <th className="px-3 py-2.5 text-right">Struk</th>
                              <th className="px-3 py-2.5 text-right">Omzet</th>
                              <th className="px-3 py-2.5 text-right">
                                Est. HPP
                              </th>
                              <th className="px-3 py-2.5 text-right">
                                Est. Laba
                              </th>
                              <th className="px-3 py-2.5 text-right">Margin</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {report.topProducts.map((p, idx) => (
                              <tr key={p.productId} className="hover:bg-slate-50">
                                <td className="px-3 py-3 font-bold text-slate-600">
                                  {idx + 1}
                                </td>
                                <td className="px-3 py-3">
                                  <div className="font-extrabold text-slate-900">
                                    {p.name}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-600">
                                    {p.sku}
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-800">
                                  {formatQty(p.qtyBaseSold)} {p.baseUnit}
                                </td>
                                <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                                  {p.transactionsCount}
                                </td>
                                <td className="px-3 py-3 text-right font-extrabold tabular-nums text-slate-900">
                                  {formatRupiah(p.revenue)}
                                </td>
                                <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                                  {formatRupiah(p.cogs)}
                                </td>
                                <td className="px-3 py-3 text-right font-extrabold tabular-nums text-emerald-800">
                                  {formatRupiah(p.profit)}
                                </td>
                                <td className="px-3 py-3 text-right">
                                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-extrabold text-emerald-900">
                                    {p.marginPct}%
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </>
              )}

              {/* TAB PERFORMA KASIR */}
              {detailTab === "cashiers" && (
                <>
                  {report.cashierPerformance.length === 0 ? (
                    <div className="py-10 text-center text-xs font-semibold text-slate-600">
                      Belum ada aktivitas kasir pada periode ini.
                    </div>
                  ) : (
                    <>
                      {/* Kartu Mobile/Tablet (< lg) */}
                      <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                        {report.cashierPerformance.map((c) => (
                          <article
                            key={c.cashierUserId}
                            className="min-w-0 rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="truncate text-sm font-extrabold text-slate-900">
                                {c.cashierName}
                              </h3>
                              <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold">
                                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-emerald-900">
                                  {c.completedTransactions} selesai
                                </span>
                                {c.voidedTransactions > 0 && (
                                  <span className="rounded-md bg-red-100 px-2 py-0.5 text-red-800">
                                    {c.voidedTransactions} void
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-600">
                                  Omzet Bersih
                                </div>
                                <div className="mt-0.5 font-extrabold tabular-nums text-slate-900">
                                  {formatRupiah(c.netRevenue)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-600">
                                  Estimasi Laba
                                </div>
                                <div className="mt-0.5 font-extrabold tabular-nums text-emerald-800">
                                  {formatRupiah(c.estimatedProfit)}
                                </div>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>

                      {/* Tabel Desktop (lg+) */}
                      <div className="hidden overflow-x-auto lg:block">
                        <table className="w-full min-w-150 border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-canvas-border bg-surface-muted text-xs font-bold text-ink">
                              <th className="px-3 py-2.5">Nama Kasir</th>
                              <th className="px-3 py-2.5 text-right">
                                Transaksi Selesai
                              </th>
                              <th className="px-3 py-2.5 text-right">
                                Transaksi Void
                              </th>
                              <th className="px-3 py-2.5 text-right">
                                Omzet Bersih
                              </th>
                              <th className="px-3 py-2.5 text-right">
                                Estimasi Laba
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {report.cashierPerformance.map((c) => (
                              <tr
                                key={c.cashierUserId}
                                className="hover:bg-slate-50"
                              >
                                <td className="px-3 py-3 font-extrabold text-slate-900">
                                  {c.cashierName}
                                </td>
                                <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-800">
                                  {c.completedTransactions}
                                </td>
                                <td className="px-3 py-3 text-right font-bold tabular-nums text-red-700">
                                  {c.voidedTransactions}
                                </td>
                                <td className="px-3 py-3 text-right font-extrabold tabular-nums text-slate-900">
                                  {formatRupiah(c.netRevenue)}
                                </td>
                                <td className="px-3 py-3 text-right font-extrabold tabular-nums text-emerald-800">
                                  {formatRupiah(c.estimatedProfit)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </>
              )}

              {/* TAB DETAIL TRANSAKSI */}
              {detailTab === "transactions" && (
                <>
                  {report.transactionsTruncated && (
                    <div
                      role="status"
                      className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900"
                    >
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-amber-700"
                        aria-hidden="true"
                      />
                      <span>
                        Menampilkan {report.transactions.length} transaksi
                        terbaru dari{" "}
                        {(
                          report.transactionsTotal ??
                          report.summary.totalTransactions
                        ).toLocaleString("id-ID")}{" "}
                        transaksi. Unduh Excel untuk data lengkap.
                      </span>
                    </div>
                  )}
                  {report.transactions.length === 0 ? (
                    <div className="py-10 text-center text-xs font-semibold text-slate-600">
                      Belum ada transaksi pada periode ini.
                    </div>
                  ) : (
                    <>
                      {/* Kartu Mobile/Tablet (< lg) */}
                      <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                        {report.transactions.map((tx) => (
                          <article
                            key={tx.id}
                            className={`flex min-w-0 flex-col justify-between rounded-2xl border p-3.5 ${
                              tx.status === "VOIDED"
                                ? "border-red-200 bg-red-50/40"
                                : "border-slate-200 bg-surface-muted/50"
                            }`}
                          >
                            <div className="space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="truncate font-mono text-xs font-extrabold text-slate-900">
                                    {tx.receiptNumber}
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-slate-600">
                                    {tx.soldAtJakarta}
                                  </div>
                                </div>
                                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                                  <span
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                      tx.status === "VOIDED"
                                        ? "bg-red-100 text-red-800"
                                        : tx.status === "PARTIAL_RETURN"
                                          ? "bg-amber-100 text-amber-900"
                                          : "bg-emerald-100 text-emerald-900"
                                    }`}
                                  >
                                    {tx.status === "PARTIAL_RETURN"
                                      ? "RETUR"
                                      : tx.status}
                                  </span>
                                  {tx.hasStockShortage &&
                                    tx.status !== "VOIDED" && (
                                      <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                        Minus
                                      </span>
                                    )}
                                </div>
                              </div>

                              <div className="space-y-0.5 text-xs text-slate-700">
                                <div className="font-bold text-slate-800">
                                  [{tx.storeCode}] {tx.storeName}
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  Kasir: {tx.cashierName} · Pelanggan:{" "}
                                  {tx.customerName ?? "Umum"}
                                </div>
                                <div className="text-[11px] font-semibold text-slate-700">
                                  Bayar: {tx.paymentMethods.join(" + ")}
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
                                <div>
                                  <div className="text-[10px] font-bold uppercase text-slate-600">
                                    Total
                                  </div>
                                  <div
                                    className={`mt-0.5 font-extrabold tabular-nums ${
                                      tx.status === "VOIDED"
                                        ? "text-slate-500 line-through"
                                        : "text-slate-900"
                                    }`}
                                  >
                                    {formatRupiah(tx.grandTotal)}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold uppercase text-slate-600">
                                    Est. Laba
                                  </div>
                                  <div
                                    className={`mt-0.5 font-extrabold tabular-nums ${
                                      tx.status === "VOIDED"
                                        ? "text-slate-500"
                                        : "text-emerald-800"
                                    }`}
                                  >
                                    {formatRupiah(tx.profit)}
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="mt-3">
                              {tx.storeId === auth.store.id ? (
                                <button
                                  type="button"
                                  disabled={loadingReceiptId === tx.id}
                                  onClick={() => handleViewReceipt(tx.id)}
                                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 disabled:opacity-50"
                                >
                                  {loadingReceiptId === tx.id
                                    ? "Memuat Struk..."
                                    : "Lihat & Cetak Struk"}
                                </button>
                              ) : (
                                <div className="rounded-xl bg-slate-100 py-2.5 text-center text-[11px] font-semibold text-slate-600">
                                  Transaksi cabang lain
                                </div>
                              )}
                            </div>
                          </article>
                        ))}
                      </div>

                      {/* Tabel Desktop (lg+) */}
                      <div className="hidden overflow-x-auto lg:block">
                        <table className="w-full min-w-220 border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-canvas-border bg-surface-muted text-xs font-bold text-ink">
                              <th className="px-3 py-2.5">
                                No. Struk &amp; Waktu
                              </th>
                              <th className="px-3 py-2.5">Cabang / Kasir</th>
                              <th className="px-3 py-2.5">Pelanggan</th>
                              <th className="px-3 py-2.5">Metode</th>
                              <th className="px-3 py-2.5 text-right">Total</th>
                              <th className="px-3 py-2.5 text-right">
                                Est. Laba
                              </th>
                              <th className="px-3 py-2.5">Status</th>
                              <th className="px-3 py-2.5 text-right">Struk</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {report.transactions.map((tx) => (
                              <tr
                                key={tx.id}
                                className={
                                  tx.status === "VOIDED"
                                    ? "bg-red-50/40"
                                    : "hover:bg-slate-50"
                                }
                              >
                                <td className="px-3 py-3">
                                  <div className="font-mono font-extrabold text-slate-900">
                                    {tx.receiptNumber}
                                  </div>
                                  <div className="text-[11px] text-slate-600">
                                    {tx.soldAtJakarta}
                                  </div>
                                </td>
                                <td className="px-3 py-3">
                                  <div className="font-bold text-slate-800">
                                    [{tx.storeCode}] {tx.storeName}
                                  </div>
                                  <div className="text-[11px] text-slate-600">
                                    Kasir: {tx.cashierName}
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-slate-700">
                                  {tx.customerName ?? "Umum"}
                                </td>
                                <td className="px-3 py-3 font-semibold text-slate-700">
                                  {tx.paymentMethods.join(" + ")}
                                </td>
                                <td
                                  className={`px-3 py-3 text-right font-extrabold tabular-nums ${
                                    tx.status === "VOIDED"
                                      ? "text-slate-500 line-through"
                                      : "text-slate-900"
                                  }`}
                                >
                                  {formatRupiah(tx.grandTotal)}
                                </td>
                                <td
                                  className={`px-3 py-3 text-right font-bold tabular-nums ${
                                    tx.status === "VOIDED"
                                      ? "text-slate-500"
                                      : "text-emerald-800"
                                  }`}
                                >
                                  {formatRupiah(tx.profit)}
                                </td>
                                <td className="px-3 py-3">
                                  <div className="flex flex-wrap gap-1">
                                    <span
                                      className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                        tx.status === "VOIDED"
                                          ? "bg-red-100 text-red-800"
                                          : tx.status === "PARTIAL_RETURN"
                                            ? "bg-amber-100 text-amber-900"
                                            : "bg-emerald-100 text-emerald-900"
                                      }`}
                                    >
                                      {tx.status === "PARTIAL_RETURN"
                                        ? "RETUR SEBAGIAN"
                                        : tx.status}
                                    </span>
                                    {tx.hasStockShortage &&
                                      tx.status !== "VOIDED" && (
                                        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                          Minus
                                        </span>
                                      )}
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-right">
                                  {tx.storeId === auth.store.id ? (
                                    <button
                                      type="button"
                                      disabled={loadingReceiptId === tx.id}
                                      onClick={() => handleViewReceipt(tx.id)}
                                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 disabled:opacity-50"
                                    >
                                      {loadingReceiptId === tx.id
                                        ? "..."
                                        : "Lihat"}
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-slate-500">
                                      Cabang lain
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </>
              )}
            </section>
          </>
        )}
          </>
        )}
      </main>

      {/* Modal Struk Detail */}
      {activeReceipt && (
        <ReceiptModal
          sale={activeReceipt}
          tenantName={auth.tenant.name}
          tenantTagline={auth.tenant.tagline}
          receiptAddress={
            auth.availableStores.find((s) => s.id === activeReceipt.storeId)
              ?.address || auth.tenant.address
          }
          receiptPhone={
            auth.availableStores.find((s) => s.id === activeReceipt.storeId)
              ?.phone || auth.tenant.phone
          }
          receiptFooter={auth.tenant.receiptFooter}
          showStoreContact={auth.tenant.showStoreContactOnReceipt ?? true}
          canVoid={isManager}
          onClose={() => setActiveReceipt(null)}
          onVoided={(updated) => {
            setActiveReceipt(updated);
            fetchReport(startDate, endDate, scope);
          }}
        />
      )}
    </WorkspaceShell>
  );
}
