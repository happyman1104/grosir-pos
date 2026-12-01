"use client";

import Decimal from "decimal.js";
import {
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  RefreshCw,
  Unlock,
  Wallet,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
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
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login");
        return;
      }
      const meJson = await meRes.json();
      setAuth(meJson.data as VerifiedAuthContext);

      const res = await fetch("/api/shifts?limit=100");
      const json = await res.json();
      if (res.ok && json.success) {
        setActiveShift(json.data.activeShift ?? null);
        setShifts(json.data.shifts ?? []);
      }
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

  if (loading || !auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-slate-700">
        Memuat data shift kasir...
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
        {/* Header Halaman */}
        <section className="flex flex-col gap-3.5 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
              <Wallet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                Shift Kasir &amp; Rekonsiliasi Laci
              </h1>
              <p className="text-xs leading-relaxed text-slate-600">
                Pantau modal awal, kas masuk/keluar operasional, dan selisih
                uang laci untuk cabang{" "}
                <strong>
                  [{auth.store.code}] {auth.store.name}
                </strong>
                .
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              onClick={() => loadShifts(true)}
              disabled={refreshing}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:flex-none"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Muat Ulang
            </button>

            {canOperate &&
              (activeShift ? (
                <button
                  type="button"
                  onClick={() => setModalShift(activeShift)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 sm:flex-none"
                >
                  <Wallet className="h-4 w-4" />
                  Kelola / Tutup Shift
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setModalShift(null)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 sm:flex-none"
                >
                  <Plus className="h-4 w-4" />
                  Buka Shift Baru
                </button>
              ))}
          </div>
        </section>

        {/* Banner Shift Sedang Aktif */}
        {activeShift ? (
          <section className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 shadow-2xs sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                    <Unlock className="h-3 w-3" />
                    {activeShift.deviceCode
                      ? `SHIFT AKTIF (${activeShift.deviceCode})`
                      : "SHIFT SEDANG BUKA"}
                  </span>
                  <span className="font-mono text-sm font-extrabold text-emerald-950">
                    {activeShift.shiftNumber}
                  </span>
                  {stats.openCount > 1 && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                      {stats.openCount} terminal aktif di cabang ini
                    </span>
                  )}
                </div>
                <p className="text-xs text-emerald-900">
                  Dibuka oleh <strong>{activeShift.openedByName}</strong> pada{" "}
                  {activeShift.openedAtJakarta}
                  {activeShift.deviceCode
                    ? ` • Terminal ${activeShift.deviceCode}`
                    : ""}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl border border-emerald-200 bg-white/80 p-3 text-xs sm:gap-4 lg:border-0 lg:bg-transparent lg:p-0">
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-bold uppercase text-emerald-800">
                    Modal Awal
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold tabular-nums text-slate-900 sm:text-sm">
                    {formatRupiah(activeShift.openingCash)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-bold uppercase text-emerald-800">
                    Tunai
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold tabular-nums text-emerald-800 sm:text-sm">
                    {formatRupiah(activeShift.cashSalesAmount)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-bold uppercase text-emerald-800">
                    Est. Laci
                  </div>
                  <div className="mt-0.5 truncate text-xs font-extrabold tabular-nums text-emerald-950 sm:text-base">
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
                className="min-h-11 w-full shrink-0 rounded-xl bg-amber-700 px-4 text-xs font-extrabold text-white hover:bg-amber-800 sm:w-auto"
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

          {filteredShifts.length === 0 ? (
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
                    <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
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
