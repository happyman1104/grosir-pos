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
import { WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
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
    let closedCount = 0;
    let discrepancyCount = 0;
    let totalNetSales = new Decimal(0);
    let netDifference = new Decimal(0);

    for (const s of shifts) {
      totalNetSales = totalNetSales.plus(new Decimal(s.totalSalesAmount || 0));
      if (s.status === "CLOSED") {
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
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
        Memuat data shift kasir...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="print:hidden">
        <WorkspaceHeader auth={auth} />
      </div>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 print:hidden">
        {/* Header Halaman */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Shift Kasir &amp; Rekonsiliasi Laci
              </h1>
              <p className="text-xs text-slate-500">
                Pantau modal awal, kas masuk/keluar operasional, dan selisih
                uang laci untuk cabang{" "}
                <strong>
                  [{auth.store.code}] {auth.store.name}
                </strong>
                .
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadShifts(true)}
              disabled={refreshing}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
                >
                  <Wallet className="h-4 w-4" />
                  Kelola / Tutup Shift Aktif
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setModalShift(null)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
                >
                  <Plus className="h-4 w-4" />
                  Buka Shift Baru
                </button>
              ))}
          </div>
        </section>

        {/* Banner Shift Sedang Aktif */}
        {activeShift ? (
          <section className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                    <Unlock className="h-3 w-3" />
                    SHIFT SEDANG BUKA
                  </span>
                  <span className="font-mono text-sm font-extrabold text-emerald-950">
                    {activeShift.shiftNumber}
                  </span>
                </div>
                <p className="text-xs text-emerald-900">
                  Dibuka oleh <strong>{activeShift.openedByName}</strong> pada{" "}
                  {activeShift.openedAtJakarta}
                  {activeShift.deviceCode
                    ? ` • Terminal ${activeShift.deviceCode}`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase text-emerald-700">
                    Modal Awal
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {formatRupiah(activeShift.openingCash)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-emerald-700">
                    Penjualan Tunai
                  </div>
                  <div className="text-sm font-extrabold text-emerald-800">
                    {formatRupiah(activeShift.cashSalesAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-emerald-700">
                    Estimasi Laci
                  </div>
                  <div className="text-base font-extrabold text-emerald-950">
                    {formatRupiah(activeShift.expectedCash)}
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-amber-700" />
              <div className="text-xs text-amber-950">
                <div className="font-extrabold">
                  Belum Ada Shift Kasir yang Terbuka
                </div>
                <p className="mt-0.5 text-amber-800">
                  Buka shift sebelum memulai transaksi harian agar uang modal
                  awal, kas keluar, dan selisih laci tercatat rapi.
                </p>
              </div>
            </div>
            {canOperate && (
              <button
                type="button"
                onClick={() => setModalShift(null)}
                className="min-h-10 rounded-xl bg-amber-600 px-4 text-xs font-extrabold text-white hover:bg-amber-700"
              >
                Buka Shift Sekarang
              </button>
            )}
          </section>
        )}

        {/* KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-[11px] font-bold uppercase text-slate-500">
              Total Riwayat Shift
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">
              {stats.totalShifts}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {stats.closedCount} shift sudah ditutup
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-[11px] font-bold uppercase text-slate-500">
              Total Omzet Tercatat
            </div>
            <div className="mt-2 text-2xl font-extrabold text-emerald-700">
              {formatRupiah(stats.totalNetSales)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Gabungan seluruh shift tampil
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-[11px] font-bold uppercase text-slate-500">
              Shift Dengan Selisih
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">
              {stats.discrepancyCount}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Dari {stats.closedCount} shift yang ditutup
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-[11px] font-bold uppercase text-slate-500">
              Akumulasi Selisih Laci
            </div>
            <div
              className={`mt-2 text-2xl font-extrabold ${
                Number(stats.netDifference) === 0
                  ? "text-emerald-700"
                  : Number(stats.netDifference) > 0
                    ? "text-blue-700"
                    : "text-red-600"
              }`}
            >
              {Number(stats.netDifference) > 0 ? "+" : ""}
              {formatRupiah(stats.netDifference)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Positif = lebih, negatif = kurang
            </p>
          </div>
        </section>

        {/* Tabel Riwayat Shift */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-extrabold text-slate-900">
              Daftar Shift Kasir
            </h2>
            <div className="flex items-center gap-1.5">
              {(["ALL", "OPEN", "CLOSED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    statusFilter === st
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st === "ALL" ? "Semua" : st === "OPEN" ? "Aktif" : "Ditutup"}
                </button>
              ))}
            </div>
          </div>

          {filteredShifts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-xs font-semibold text-slate-500">
              Belum ada data shift kasir pada filter ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-225 border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    <th className="px-3 py-2.5">No. Shift &amp; Waktu</th>
                    <th className="px-3 py-2.5">Kasir</th>
                    <th className="px-3 py-2.5 text-right">Modal Awal</th>
                    <th className="px-3 py-2.5 text-right">Omzet Bersih</th>
                    <th className="px-3 py-2.5 text-right">Ekspektasi Laci</th>
                    <th className="px-3 py-2.5 text-right">Fisik &amp; Selisih</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShifts.map((s) => {
                    const diffNum =
                      s.cashDifference !== null ? Number(s.cashDifference) : null;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-3 py-3">
                          <div className="font-mono font-extrabold text-slate-900">
                            {s.shiftNumber}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Buka: {s.openedAtJakarta}
                          </div>
                          {s.closedAtJakarta && (
                            <div className="text-[11px] text-slate-400">
                              Tutup: {s.closedAtJakarta}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-800">
                            {s.openedByName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {s.totalSalesCount} struk
                            {s.deviceCode ? ` • ${s.deviceCode}` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-slate-700">
                          {formatRupiah(s.openingCash)}
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold text-emerald-700">
                          {formatRupiah(s.totalSalesAmount)}
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-slate-900">
                          {formatRupiah(s.expectedCash)}
                        </td>
                        <td className="px-3 py-3 text-right">
                          {s.closingCashActual !== null ? (
                            <div>
                              <div className="font-bold text-slate-900">
                                {formatRupiah(s.closingCashActual)}
                              </div>
                              <div
                                className={`text-[11px] font-extrabold ${
                                  diffNum === 0
                                    ? "text-emerald-700"
                                    : diffNum && diffNum > 0
                                      ? "text-blue-700"
                                      : "text-red-600"
                                }`}
                              >
                                {diffNum === 0
                                  ? "Cocok Rp 0"
                                  : `${diffNum && diffNum > 0 ? "+" : ""}${formatRupiah(s.cashDifference ?? "0")}`}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {s.status === "OPEN" ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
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
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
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
    </div>
  );
}
