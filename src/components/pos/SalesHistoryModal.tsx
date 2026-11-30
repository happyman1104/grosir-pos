"use client";

import {
  AlertTriangle,
  Calendar,
  FileText,
  Receipt,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { SaleDTO, TodaySalesSummaryDTO } from "@/types/pos";

interface SalesHistoryModalProps {
  storeCode: string;
  onClose: () => void;
  onSelectSale: (sale: SaleDTO) => void;
}

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

function getTodayJakartaInput(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const d = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${d}`;
}

export function SalesHistoryModal({
  storeCode,
  onClose,
  onSelectSale,
}: SalesHistoryModalProps) {
  const [date, setDate] = useState(getTodayJakartaInput);
  const [search, setSearch] = useState("");
  const [sales, setSales] = useState<SaleDTO[]>([]);
  const [summary, setSummary] = useState<TodaySalesSummaryDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async (targetDate: string, keyword: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (targetDate) qs.set("date", targetDate);
      if (keyword.trim()) qs.set("search", keyword.trim());
      qs.set("limit", "100");

      const res = await fetch(`/api/sales?${qs.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setSales(json.data.sales ?? []);
        setSummary(json.data.summary ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory(date, search);
  }, [date, loadHistory]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Riwayat Transaksi Outlet [{storeCode}]
              </h2>
              <p className="text-xs text-slate-500">
                Lihat detail struk, cetak ulang, atau lakukan pembatalan (void).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Ringkasan Harian */}
        {summary && (
          <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Omzet Bersih
              </div>
              <div className="mt-1 text-base font-extrabold text-emerald-700">
                {formatRupiah(summary.grossRevenue)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Struk Selesai / Void
              </div>
              <div className="mt-1 text-base font-extrabold text-slate-900">
                {summary.completedTransactions}{" "}
                <span className="text-xs font-semibold text-red-600">
                  ({summary.voidedTransactions} void)
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Tunai Masuk
              </div>
              <div className="mt-1 text-base font-extrabold text-slate-900">
                {formatRupiah(summary.cashReceived)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                QRIS / Transfer
              </div>
              <div className="mt-1 text-base font-extrabold text-blue-700">
                {formatRupiah(summary.nonCashReceived)}
              </div>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-6 py-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2">
            <Calendar className="h-4 w-4 text-slate-500" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="text-xs font-bold text-slate-800 focus:outline-none"
            />
          </div>
          <form
            className="flex flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              loadHistory(date, search);
            }}
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor struk, kasir, atau catatan..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Cari
            </button>
          </form>
        </div>

        {/* Daftar Transaksi */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Memuat riwayat transaksi...
            </div>
          ) : sales.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center">
              <FileText className="mx-auto h-8 w-8 text-slate-400" />
              <div className="mt-2 text-sm font-bold text-slate-700">
                Belum ada transaksi pada tanggal ini
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Pilih tanggal lain atau mulai transaksi baru di layar kasir.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {sales.map((sale) => (
                <div
                  key={sale.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition hover:border-emerald-300 ${
                    sale.status === "VOIDED"
                      ? "border-red-200 bg-red-50/40"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-slate-900">
                        {sale.receiptNumber}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          sale.status === "VOIDED"
                            ? "bg-red-100 text-red-700"
                            : sale.status === "PARTIAL_RETURN"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {sale.status === "PARTIAL_RETURN"
                          ? "RETUR SEBAGIAN"
                          : sale.status}
                      </span>
                      {sale.hasStockShortage && sale.status !== "VOIDED" && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Stok Minus
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600">
                      {sale.soldAtJakarta} • Kasir: <strong>{sale.cashierName}</strong>{" "}
                      • {sale.items.length} item •{" "}
                      {sale.payments.map((p) => p.paymentMethod).join(" + ")}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div
                        className={`text-sm font-extrabold ${
                          sale.status === "VOIDED"
                            ? "text-slate-400 line-through"
                            : "text-slate-900"
                        }`}
                      >
                        {formatRupiah(
                          sale.status === "PARTIAL_RETURN"
                            ? sale.netGrandTotal
                            : sale.grandTotal,
                        )}
                      </div>
                      {sale.status === "PARTIAL_RETURN" && (
                        <div className="text-[10px] font-semibold text-amber-700">
                          Retur -{formatRupiah(sale.returnedTotal)}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500">
                        Terminal {sale.deviceCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectSale(sale)}
                      className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
                    >
                      Lihat Struk
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
