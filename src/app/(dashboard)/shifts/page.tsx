"use client";

import Decimal from "decimal.js";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  RefreshCw,
  Unlock,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { ShiftDrawerModal } from "@/components/pos/ShiftDrawerModal";
import type { VerifiedAuthContext } from "@/types/auth";
import type { CashierShiftDTO, ShiftStatus } from "@/types/shift";

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export default function ShiftsPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [activeShift, setActiveShift] = useState<CashierShiftDTO | null>(null);
  const [shifts, setShifts] = useState<CashierShiftDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | ShiftStatus>("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modal Shift: undefined = tertutup, null = buka shift baru, CashierShiftDTO = kelola/lihat detail shift
  const [modalShift, setModalShift] = useState<
    CashierShiftDTO | null | undefined
  >(undefined);

  const loadShifts = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const meRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login");
        return;
      }
      const meJson = await meRes.json().catch(() => null);
      if (!meRes.ok || !meJson?.success) {
        setLoadError(
          meJson?.message ??
            `Gagal memuat sesi pengguna (HTTP ${meRes.status}). Silakan coba muat ulang.`,
        );
        return;
      }
      setAuth(meJson.data as VerifiedAuthContext);

      const res = await fetch("/api/shifts?limit=100", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        router.push("/login");
        return;
      }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setLoadError(
          json?.message ?? `Gagal memuat data shift kasir (HTTP ${res.status}).`,
        );
        return;
      }
      setActiveShift(json.data.activeShift ?? null);
      setShifts(json.data.shifts ?? []);
    } catch {
      setLoadError(
        "Gagal terhubung ke server. Periksa koneksi internet lalu coba muat ulang.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    loadShifts();
  }, [loadShifts]);

  const filteredShifts = useMemo(() => {
    if (statusFilter === "ALL") return shifts;
    return shifts.filter((s) => s.status === statusFilter);
  }, [shifts, statusFilter]);

  const stats = useMemo(() => {
    let openCount = 0;
    let closedCount = 0;
    let discrepancyCount = 0;
    let totalNetSales = new Decimal(0);
    let netDifference = new Decimal(0);

    for (const s of shifts) {
      totalNetSales = totalNetSales.plus(new Decimal(s.totalSalesAmount || 0));
      if (s.status === "OPEN") {
        openCount++;
      } else if (s.status === "CLOSED") {
        closedCount++;
        const diff = new Decimal(s.cashDifference || 0);
        netDifference = netDifference.plus(diff);
        if (!diff.isZero()) {
          discrepancyCount++;
        }
      }
    }

    return {
      totalShifts: shifts.length,
      openCount,
      closedCount,
      discrepancyCount,
      totalNetSales: totalNetSales.toFixed(2),
      netDifference: netDifference.toFixed(2),
    };
  }, [shifts]);

  const canOperate =
    auth?.role === "OWNER" || auth?.role === "ADMIN" || auth?.role === "CASHIER";

  if (loading && !auth) {
    return <PageSkeleton label="Memuat data shift kasir..." />;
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
              <h1 className="text-base font-extrabold text-ink">
                Gagal Memuat Shift Kasir
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {loadError ??
                  "Data shift kasir tidak dapat dimuat. Silakan coba muat ulang."}
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void loadShifts(false)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-deep"
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Coba Muat Ulang
            </button>
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink transition hover:bg-surface-muted"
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
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6 print:hidden"
      >
        {/* Header Halaman Editorial */}
        <section className="ledger-divider flex flex-col gap-3.5 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="font-mono text-xs font-bold text-copper-ink">
              [{auth.store.code}] {auth.store.name}
            </div>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Shift Kasir &amp; Rekonsiliasi Laci
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
              Pantau modal awal, kas masuk/keluar operasional, dan selisih uang
              laci per terminal kasir.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              onClick={() => loadShifts(true)}
              disabled={refreshing}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink hover:border-pine hover:bg-surface-muted disabled:opacity-50 sm:flex-none"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Muat Ulang
            </button>

            {canOperate &&
              (activeShift ? (
                <button
                  type="button"
                  onClick={() => setModalShift(activeShift)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-copper px-4 text-xs font-extrabold text-white shadow-xs hover:bg-copper-hover active:scale-[0.99] sm:flex-none"
                >
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                  Kelola / Tutup Shift
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setModalShift(null)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-copper px-4 text-xs font-extrabold text-white shadow-xs hover:bg-copper-hover active:scale-[0.99] sm:flex-none"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Buka Shift Baru
                </button>
              ))}
          </div>
        </section>

        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadShifts(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-extrabold text-red-800 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Coba Lagi
            </button>
          </div>
        )}

        {/* Panel Fokus Gelap: Shift Sedang Aktif */}
        {activeShift ? (
          <section className="ledger-enter relative overflow-hidden rounded-2xl bg-pine p-5 text-white shadow-sm sm:p-6">
            <Image
              src="/images/grosir-ledger-bg.jpg"
              alt=""
              width={1408}
              height={768}
              priority
              sizes="100vw"
              className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0b3b2e]/95 via-[#0b3b2e]/88 to-[#0b3b2e]/76"
            />
            <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-copper px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                    <Unlock className="h-3 w-3" aria-hidden="true" />
                    {activeShift.deviceCode
                      ? `SHIFT AKTIF (${activeShift.deviceCode})`
                      : "SHIFT SEDANG BUKA"}
                  </span>
                  <span className="font-mono text-sm font-extrabold text-white">
                    {activeShift.shiftNumber}
                  </span>
                  {stats.openCount > 1 && (
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[#d8ede4]">
                      {stats.openCount} terminal aktif di cabang ini
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#d8ede4]">
                  Dibuka oleh{" "}
                  <strong className="text-white">
                    {activeShift.openedByName}
                  </strong>{" "}
                  pada {activeShift.openedAtJakarta}
                  {activeShift.deviceCode
                    ? ` · Terminal ${activeShift.deviceCode}`
                    : ""}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/15 bg-pine-deep/80 p-3 text-xs sm:gap-4 lg:min-w-88">
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-bold text-[#a9d5c4]">
                    Modal Awal
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold tabular-nums text-white sm:text-sm">
                    {formatRupiah(activeShift.openingCash)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-bold text-[#a9d5c4]">
                    Tunai Masuk
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold tabular-nums text-[#f3b699] sm:text-sm">
                    {formatRupiah(activeShift.cashSalesAmount)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-bold text-[#a9d5c4]">
                    Estimasi Laci
                  </div>
                  <div className="font-display mt-0.5 truncate text-sm font-extrabold tabular-nums text-white sm:text-base">
                    {formatRupiah(activeShift.expectedCash)}
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-start gap-3 sm:items-center">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-800 sm:mt-0" />
              <div className="min-w-0 text-xs text-amber-950">
                <div className="font-extrabold">
                  {auth.device
                    ? `Belum Ada Shift Terbuka di Terminal ${auth.device.deviceCode}`
                    : "Belum Ada Shift Kasir yang Terbuka"}
                </div>
                <p className="mt-0.5 text-amber-900">
                  {stats.openCount > 0
                    ? `Saat ini ada ${stats.openCount} terminal lain yang sedang aktif di cabang ini. Setiap meja kasir membuka shift dan laci kas terpisah agar rekonsiliasi uang tidak tercampur.`
                    : "Buka shift sebelum memulai transaksi harian agar uang modal awal, kas keluar, dan selisih laci tercatat rapi."}
                </p>
              </div>
            </div>
            {canOperate && (
              <button
                type="button"
                onClick={() => setModalShift(null)}
                className="min-h-11 w-full shrink-0 rounded-xl bg-copper px-4 text-xs font-extrabold text-white hover:bg-copper-hover sm:w-auto"
              >
                {auth.device
                  ? `Buka Shift (${auth.device.deviceCode})`
                  : "Buka Shift Sekarang"}
              </button>
            )}
          </section>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-4">
            <div className="text-[11px] font-bold uppercase text-slate-600">
              Total Riwayat Shift
            </div>
            <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900 sm:mt-2 sm:text-2xl">
              {stats.totalShifts}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 sm:text-xs">
              {stats.closedCount} shift ditutup
            </p>
          </div>
          <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-4">
            <div className="text-[11px] font-bold uppercase text-slate-600">
              Total Omzet
            </div>
            <div className="mt-1.5 truncate text-lg font-extrabold tabular-nums text-emerald-800 sm:mt-2 sm:text-2xl">
              {formatRupiah(stats.totalNetSales)}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 sm:text-xs">
              Gabungan shift tampil
            </p>
          </div>
          <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-4">
            <div className="text-[11px] font-bold uppercase text-slate-600">
              Shift Selisih
            </div>
            <div className="mt-1.5 text-xl font-extrabold tabular-nums text-slate-900 sm:mt-2 sm:text-2xl">
              {stats.discrepancyCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 sm:text-xs">
              Dari {stats.closedCount} shift ditutup
            </p>
          </div>
          <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-4">
            <div className="text-[11px] font-bold uppercase text-slate-600">
              Akumulasi Selisih
            </div>
            <div
              className={`mt-1.5 truncate text-lg font-extrabold tabular-nums sm:mt-2 sm:text-2xl ${
                Number(stats.netDifference) === 0
                  ? "text-emerald-800"
                  : Number(stats.netDifference) > 0
                    ? "text-blue-800"
                    : "text-red-700"
              }`}
            >
              {Number(stats.netDifference) > 0 ? "+" : ""}
              {formatRupiah(stats.netDifference)}
            </div>
            <p className="mt-1 text-[11px] text-slate-600 sm:text-xs">
              + lebih, - kurang
            </p>
          </div>
        </section>

        {/* Daftar Riwayat Shift: Kartu Responsif (HP/Tablet) & Tabel (Desktop) */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">
              Daftar Shift Kasir
            </h2>
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center">
              {(["ALL", "OPEN", "CLOSED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  aria-pressed={statusFilter === st}
                  className={`min-h-10 rounded-xl px-3 text-xs font-bold transition ${
                    statusFilter === st
                      ? "bg-emerald-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {st === "ALL" ? "Semua" : st === "OPEN" ? "Aktif" : "Ditutup"}
                </button>
              ))}
            </div>
          </div>

          {loadError && filteredShifts.length === 0 ? null : filteredShifts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-xs font-semibold text-slate-600">
              Belum ada data shift kasir pada filter ini.
            </div>
          ) : (
            <>
              {/* Mode HP & Tablet (< lg): Kartu Shift */}
              <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                {filteredShifts.map((s) => {
                  const diffNum =
                    s.cashDifference !== null ? Number(s.cashDifference) : null;
                  return (
                    <article
                      key={s.id}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-mono text-xs font-extrabold text-slate-900">
                              {s.shiftNumber}
                            </div>
                            <div className="mt-0.5 text-xs font-bold text-slate-800">
                              {s.openedByName}
                              <span className="font-normal text-slate-600">
                                {" "}
                                ({s.totalSalesCount} struk
                                {s.deviceCode ? ` · ${s.deviceCode}` : ""})
                              </span>
                            </div>
                          </div>
                          {s.status === "OPEN" ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                              <CheckCircle2 className="h-3 w-3" />
                              AKTIF
                            </span>
                          ) : (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                              <Lock className="h-3 w-3" />
                              DITUTUP
                            </span>
                          )}
                        </div>

                        <div className="space-y-0.5 text-[11px] text-slate-600">
                          <div>Buka: {s.openedAtJakarta}</div>
                          {s.closedAtJakarta && (
                            <div>Tutup: {s.closedAtJakarta}</div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-600">
                              Modal Awal
                            </div>
                            <div className="mt-0.5 font-bold tabular-nums text-slate-800">
                              {formatRupiah(s.openingCash)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-600">
                              Omzet Bersih
                            </div>
                            <div className="mt-0.5 font-extrabold tabular-nums text-emerald-800">
                              {formatRupiah(s.totalSalesAmount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-600">
                              Ekspektasi Laci
                            </div>
                            <div className="mt-0.5 font-bold tabular-nums text-slate-900">
                              {formatRupiah(s.expectedCash)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-600">
                              Fisik &amp; Selisih
                            </div>
                            {s.closingCashActual !== null ? (
                              <div className="mt-0.5">
                                <div className="font-bold tabular-nums text-slate-900">
                                  {formatRupiah(s.closingCashActual)}
                                </div>
                                <div
                                  className={`text-[11px] font-extrabold tabular-nums ${
                                    diffNum === 0
                                      ? "text-emerald-800"
                                      : diffNum && diffNum > 0
                                        ? "text-blue-800"
                                        : "text-red-700"
                                  }`}
                                >
                                  {diffNum === 0
                                    ? "Cocok Rp 0"
                                    : `${diffNum && diffNum > 0 ? "+" : ""}${formatRupiah(s.cashDifference ?? "0")}`}
                                </div>
                              </div>
                            ) : (
                              <div className="mt-0.5 font-semibold text-slate-500">
                                Belum tutup
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setModalShift(s)}
                        className={`mt-3 min-h-11 w-full rounded-xl text-xs font-bold transition active:scale-[0.99] ${
                          s.status === "OPEN"
                            ? "bg-emerald-700 text-white hover:bg-emerald-800"
                            : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                        }`}
                      >
                        {s.status === "OPEN"
                          ? "Kelola / Tutup Shift"
                          : "Lihat Detail & Cetak"}
                      </button>
                    </article>
                  );
                })}
              </div>

              {/* Mode Desktop (lg+): Tabel Penuh */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-225 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-canvas-border bg-surface-muted text-xs font-bold text-ink">
                      <th className="px-3 py-2.5">No. Shift &amp; Waktu</th>
                      <th className="px-3 py-2.5">Kasir</th>
                      <th className="px-3 py-2.5 text-right">Modal Awal</th>
                      <th className="px-3 py-2.5 text-right">Omzet Bersih</th>
                      <th className="px-3 py-2.5 text-right">Ekspektasi Laci</th>
                      <th className="px-3 py-2.5 text-right">
                        Fisik &amp; Selisih
                      </th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredShifts.map((s) => {
                      const diffNum =
                        s.cashDifference !== null
                          ? Number(s.cashDifference)
                          : null;
                      return (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="px-3 py-3">
                            <div className="font-mono font-extrabold text-slate-900">
                              {s.shiftNumber}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              Buka: {s.openedAtJakarta}
                            </div>
                            {s.closedAtJakarta && (
                              <div className="text-[11px] text-slate-500">
                                Tutup: {s.closedAtJakarta}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-bold text-slate-800">
                              {s.openedByName}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {s.totalSalesCount} struk
                              {s.deviceCode ? ` • ${s.deviceCode}` : ""}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-700">
                            {formatRupiah(s.openingCash)}
                          </td>
                          <td className="px-3 py-3 text-right font-extrabold tabular-nums text-emerald-800">
                            {formatRupiah(s.totalSalesAmount)}
                          </td>
                          <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">
                            {formatRupiah(s.expectedCash)}
                          </td>
                          <td className="px-3 py-3 text-right">
                            {s.closingCashActual !== null ? (
                              <div>
                                <div className="font-bold tabular-nums text-slate-900">
                                  {formatRupiah(s.closingCashActual)}
                                </div>
                                <div
                                  className={`text-[11px] font-extrabold tabular-nums ${
                                    diffNum === 0
                                      ? "text-emerald-800"
                                      : diffNum && diffNum > 0
                                        ? "text-blue-800"
                                        : "text-red-700"
                                  }`}
                                >
                                  {diffNum === 0
                                    ? "Cocok Rp 0"
                                    : `${diffNum && diffNum > 0 ? "+" : ""}${formatRupiah(s.cashDifference ?? "0")}`}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-500">-</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {s.status === "OPEN" ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                <CheckCircle2 className="h-3 w-3" />
                                AKTIF
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                                <Lock className="h-3 w-3" />
                                DITUTUP
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setModalShift(s)}
                              className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900"
                            >
                              {s.status === "OPEN"
                                ? "Kelola / Tutup"
                                : "Detail & Cetak"}
                            </button>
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

      {/* Modal Shift Kasir */}
      {modalShift !== undefined && (
        <ShiftDrawerModal
          tenantName={auth.tenant.name}
          storeCode={auth.store.code}
          storeName={auth.store.name}
          deviceCode={auth.device?.deviceCode ?? null}
          shift={modalShift}
          canOperate={canOperate}
          onClose={() => setModalShift(undefined)}
          onShiftChanged={() => {
            loadShifts(true);
          }}
        />
      )}
    </WorkspaceShell>
  );
}
