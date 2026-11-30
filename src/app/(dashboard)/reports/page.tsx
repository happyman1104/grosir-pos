"use client";

import {
  AlertTriangle,
  Banknote,
  BarChart3,
  Calendar,
  CreditCard,
  FileSpreadsheet,
  Lock,
  Package,
  QrCode,
  Receipt,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { ReceiptModal } from "@/components/pos/ReceiptModal";
import type { VerifiedAuthContext } from "@/types/auth";
import type { SaleDTO } from "@/types/pos";
import type { ReportScope, SalesReportDTO } from "@/types/report";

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

  const [report, setReport] = useState<SalesReportDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("products");

  // Modal Struk Detail
  const [activeReceipt, setActiveReceipt] = useState<SaleDTO | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);

  const fetchReport = useCallback(
    async (nextStart: string, nextEnd: string, nextScope: ReportScope) => {
      setLoading(true);
      setError(null);
      try {
        const meRes = await fetch("/api/auth/me");
        if (!meRes.ok) {
          router.push("/login");
          return;
        }
        const meJson = await meRes.json();
        const verifiedAuth = meJson.data as VerifiedAuthContext;
        setAuth(verifiedAuth);

        if (verifiedAuth.role !== "OWNER" && verifiedAuth.role !== "ADMIN") {
          return;
        }

        const qs = new URLSearchParams({
          startDate: nextStart,
          endDate: nextEnd,
          scope: nextScope,
        });
        const repRes = await fetch(`/api/reports/sales?${qs.toString()}`);
        const repJson = await repRes.json();

        if (!repRes.ok || !repJson.success) {
          setError(
            repJson.issues?.[0]?.message ??
              repJson.message ??
              "Gagal memuat laporan penjualan.",
          );
          return;
        }

        setReport(repJson.data);
      } catch {
        setError("Gagal terhubung ke server.");
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    fetchReport(startDate, endDate, scope);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
      const qs = new URLSearchParams({
        startDate,
        endDate,
        scope,
      });
      const res = await fetch(`/api/reports/sales/export?${qs.toString()}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setError(errJson?.message ?? "Gagal mengunduh file Excel (.xlsx).");
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] ?? `Laporan-Penjualan-${startDate}-sd-${endDate}.xlsx`;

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
    setLoadingReceiptId(saleId);
    try {
      const res = await fetch(`/api/sales/${saleId}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setActiveReceipt(json.data);
      }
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
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-slate-700">
        Memuat laporan penjualan...
      </div>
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
        className="mx-auto max-w-7xl space-y-6 px-4 py-6"
      >
        {/* Header & Tombol Ekspor Excel Murni (.xlsx) */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
              <BarChart3 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Laporan Penjualan &amp; Estimasi Laba
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                Analitik omzet, HPP, margin kotor, produk terlaris, dan performa
                kasir dengan ekspor Excel murni (<code>.xlsx</code>).
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={exporting || loading}
            onClick={handleExportExcel}
            className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>
              {exporting ? "Menyiapkan Excel..." : "Unduh Excel (.xlsx)"}
            </span>
          </button>
        </section>

        {/* Filter Periode & Cakupan Cabang */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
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
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    activePreset === preset.id
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800"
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
              className="flex flex-wrap items-end gap-2.5"
            >
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">
                  Dari Tanggal (WIB)
                </label>
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setActivePreset("CUSTOM");
                    }}
                    className="text-xs font-bold text-slate-800 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">
                  Sampai Tanggal (WIB)
                </label>
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setActivePreset("CUSTOM");
                    }}
                    className="text-xs font-bold text-slate-800 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">
                  Cakupan Cabang
                </label>
                <select
                  value={scope}
                  onChange={(e) => {
                    const nextScope = e.target.value as ReportScope;
                    setScope(nextScope);
                    fetchReport(startDate, endDate, nextScope);
                  }}
                  className="min-h-9.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:border-emerald-600 focus:outline-none"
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
                className="min-h-9.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? "Memuat..." : "Terapkan"}
              </button>
            </form>
          </div>
        </section>

        {/* Banner Error */}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {report && (
          <>
            {/* 4 KPI Cards */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Omzet Bersih
                  </span>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Wallet className="h-5 w-5" />
                  </div>
                </div>
                <div className="mt-3 text-2xl font-extrabold text-emerald-700">
                  {formatRupiah(report.summary.netRevenue)}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Diskon: {formatRupiah(report.summary.totalDiscounts)}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Estimasi Laba Kotor
                  </span>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold text-slate-900">
                    {formatRupiah(report.summary.grossProfit)}
                  </span>
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                    {report.summary.grossMarginPct}%
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Omzet bersih dikurangi HPP barang
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Estimasi HPP (Modal)
                  </span>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <Package className="h-5 w-5" />
                  </div>
                </div>
                <div className="mt-3 text-2xl font-extrabold text-slate-900">
                  {formatRupiah(report.summary.estimatedCogs)}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Berdasarkan snapshot harga modal saat jual
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Transaksi Selesai
                  </span>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Receipt className="h-5 w-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold text-slate-900">
                    {report.summary.completedTransactions}
                  </span>
                  {report.summary.voidedTransactions > 0 && (
                    <span className="text-xs font-bold text-red-600">
                      ({report.summary.voidedTransactions} void)
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Rata-rata: {formatRupiah(report.summary.averageOrderValue)}
                  /struk
                </p>
              </div>
            </section>

            {/* Grafik Tren Harian + Metode Pembayaran */}
            <section className="grid gap-5 lg:grid-cols-12">
              {/* Tren Harian */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Tren Omzet &amp; Laba Harian
                    </h2>
                    <p className="text-xs text-slate-500">
                      {report.meta.storeName} • {report.meta.startDate} s/d{" "}
                      {report.meta.endDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-bold">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                      Omzet
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-800" />
                      Laba
                    </span>
                  </div>
                </div>

                {report.dailySeries.length === 0 ||
                report.summary.completedTransactions === 0 ? (
                  <div className="mt-6 rounded-xl border border-dashed border-slate-200 py-14 text-center text-xs font-semibold text-slate-400">
                    Belum ada transaksi selesai pada periode ini.
                  </div>
                ) : (
                  <div className="mt-5 overflow-x-auto pb-2">
                    <div
                      className="flex h-52 items-end gap-2"
                      style={{
                        minWidth: `${Math.max(report.dailySeries.length * 42, 320)}px`,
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
                                className="w-3.5 rounded-t-md bg-emerald-500 transition-all group-hover:bg-emerald-600"
                                style={{
                                  height: `${rev > 0 ? Math.max(revPct, 4) : 2}%`,
                                }}
                              />
                              <div
                                className="w-2.5 rounded-t-md bg-slate-800 transition-all group-hover:bg-slate-950"
                                style={{
                                  height: `${prof > 0 ? Math.max(profPct, 3) : 0}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] font-semibold text-slate-500">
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
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-4">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Rincian Metode Pembayaran
                </h2>
                <p className="text-xs text-slate-500">
                  Proporsi penerimaan bersih transaksi selesai
                </p>

                <div className="mt-5 space-y-4">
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
                            <Icon className="h-4 w-4 text-slate-500" />
                            {meta.label}
                          </span>
                          <span className="font-extrabold text-slate-900">
                            {formatRupiah(item.totalAmount)}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${meta.barColor}`}
                            style={{ width: `${Number(item.percentage)}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-500">
                          <span>{item.transactionCount} struk</span>
                          <span className="font-bold">{item.percentage}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Tab Analitik Detail */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1">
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
                        label: `Detail Transaksi (${report.transactions.length})`,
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
                        className={`flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
                          active
                            ? "bg-white text-emerald-700 shadow-xs"
                            : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <span className="text-[11px] text-slate-500">
                  Semua tab ini turut disertakan sebagai worksheet terpisah pada
                  ekspor Excel (<code>.xlsx</code>).
                </span>
              </div>

              {/* TAB PRODUK TERLARIS */}
              {detailTab === "products" && (
                <div className="overflow-x-auto">
                  {report.topProducts.length === 0 ? (
                    <div className="py-10 text-center text-xs font-semibold text-slate-500">
                      Belum ada data penjualan produk pada periode ini.
                    </div>
                  ) : (
                    <table className="w-full min-w-190 border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          <th className="px-3 py-2.5">#</th>
                          <th className="px-3 py-2.5">Produk</th>
                          <th className="px-3 py-2.5 text-right">
                            Terjual (Dasar)
                          </th>
                          <th className="px-3 py-2.5 text-right">Struk</th>
                          <th className="px-3 py-2.5 text-right">Omzet</th>
                          <th className="px-3 py-2.5 text-right">Est. HPP</th>
                          <th className="px-3 py-2.5 text-right">Est. Laba</th>
                          <th className="px-3 py-2.5 text-right">Margin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.topProducts.map((p, idx) => (
                          <tr key={p.productId} className="hover:bg-slate-50">
                            <td className="px-3 py-3 font-bold text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-extrabold text-slate-900">
                                {p.name}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {p.sku}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right font-bold text-slate-800">
                              {formatQty(p.qtyBaseSold)} {p.baseUnit}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-600">
                              {p.transactionsCount}
                            </td>
                            <td className="px-3 py-3 text-right font-extrabold text-slate-900">
                              {formatRupiah(p.revenue)}
                            </td>
                            <td className="px-3 py-3 text-right text-slate-600">
                              {formatRupiah(p.cogs)}
                            </td>
                            <td className="px-3 py-3 text-right font-extrabold text-emerald-700">
                              {formatRupiah(p.profit)}
                            </td>
                            <td className="px-3 py-3 text-right">
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-extrabold text-emerald-800">
                                {p.marginPct}%
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* TAB PERFORMA KASIR */}
              {detailTab === "cashiers" && (
                <div className="overflow-x-auto">
                  {report.cashierPerformance.length === 0 ? (
                    <div className="py-10 text-center text-xs font-semibold text-slate-500">
                      Belum ada aktivitas kasir pada periode ini.
                    </div>
                  ) : (
                    <table className="w-full min-w-150 border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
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
                            <td className="px-3 py-3 text-right font-bold text-slate-800">
                              {c.completedTransactions}
                            </td>
                            <td className="px-3 py-3 text-right font-bold text-red-600">
                              {c.voidedTransactions}
                            </td>
                            <td className="px-3 py-3 text-right font-extrabold text-slate-900">
                              {formatRupiah(c.netRevenue)}
                            </td>
                            <td className="px-3 py-3 text-right font-extrabold text-emerald-700">
                              {formatRupiah(c.estimatedProfit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* TAB DETAIL TRANSAKSI */}
              {detailTab === "transactions" && (
                <div className="overflow-x-auto">
                  {report.transactions.length === 0 ? (
                    <div className="py-10 text-center text-xs font-semibold text-slate-500">
                      Belum ada transaksi pada periode ini.
                    </div>
                  ) : (
                    <table className="w-full min-w-220 border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          <th className="px-3 py-2.5">No. Struk &amp; Waktu</th>
                          <th className="px-3 py-2.5">Cabang / Kasir</th>
                          <th className="px-3 py-2.5">Pelanggan</th>
                          <th className="px-3 py-2.5">Metode</th>
                          <th className="px-3 py-2.5 text-right">Total</th>
                          <th className="px-3 py-2.5 text-right">Est. Laba</th>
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
                              <div className="text-[11px] text-slate-500">
                                {tx.soldAtJakarta}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-bold text-slate-800">
                                [{tx.storeCode}] {tx.storeName}
                              </div>
                              <div className="text-[11px] text-slate-500">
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
                              className={`px-3 py-3 text-right font-extrabold ${
                                tx.status === "VOIDED"
                                  ? "text-slate-400 line-through"
                                  : "text-slate-900"
                              }`}
                            >
                              {formatRupiah(tx.grandTotal)}
                            </td>
                            <td
                              className={`px-3 py-3 text-right font-bold ${
                                tx.status === "VOIDED"
                                  ? "text-slate-400"
                                  : "text-emerald-700"
                              }`}
                            >
                              {formatRupiah(tx.profit)}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1">
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                    tx.status === "VOIDED"
                                      ? "bg-red-100 text-red-700"
                                      : tx.status === "PARTIAL_RETURN"
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-emerald-100 text-emerald-800"
                                  }`}
                                >
                                  {tx.status === "PARTIAL_RETURN"
                                    ? "RETUR SEBAGIAN"
                                    : tx.status}
                                </span>
                                {tx.hasStockShortage &&
                                  tx.status !== "VOIDED" && (
                                    <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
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
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-50"
                                >
                                  {loadingReceiptId === tx.id
                                    ? "..."
                                    : "Lihat"}
                                </button>
                              ) : (
                                <span className="text-[10px] text-slate-400">
                                  Cabang lain
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Modal Struk Detail */}
      {activeReceipt && (
        <ReceiptModal
          sale={activeReceipt}
          tenantName={auth.tenant.name}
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
