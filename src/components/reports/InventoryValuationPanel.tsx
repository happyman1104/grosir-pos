"use client";

import {
  AlertTriangle,
  Archive,
  Boxes,
  Clock3,
  Layers,
  Package,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import type {
  DeadStockDaysOption,
  InventoryProductValuationRowDTO,
  InventoryReportDTO,
  ReportScope,
} from "@/types/report";

type InventorySubTab = "categories" | "lowStock" | "deadStock" | "all";

interface InventoryValuationPanelProps {
  storeCode: string;
  scope: ReportScope;
  deadStockDays: DeadStockDaysOption;
  report: InventoryReportDTO | null;
  loading: boolean;
  onChangeScope: (nextScope: ReportScope) => void;
  onChangeDeadStockDays: (days: DeadStockDaysOption) => void;
  onRefresh: () => void;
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

function formatQty(value: string): string {
  const num = Number(value);
  if (Number.isNaN(num)) return value;
  return Number.isInteger(num)
    ? num.toLocaleString("id-ID")
    : num.toFixed(3).replace(/\.?0+$/, "");
}

function StatusBadge({ row }: { row: InventoryProductValuationRowDTO }) {
  if (row.isShortage) {
    return (
      <span className="inline-flex rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-800">
        Stok Minus
      </span>
    );
  }
  if (row.isLowStock) {
    return (
      <span className="inline-flex rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
        Menipis
      </span>
    );
  }
  if (row.isDeadStock) {
    return (
      <span className="inline-flex rounded-md bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-900">
        Tidak Terjual
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
      Normal
    </span>
  );
}

export function InventoryValuationPanel({
  storeCode,
  scope,
  deadStockDays,
  report,
  loading,
  onChangeScope,
  onChangeDeadStockDays,
  onRefresh,
}: InventoryValuationPanelProps) {
  const [subTab, setSubTab] = useState<InventorySubTab>("categories");

  const activeRows: InventoryProductValuationRowDTO[] =
    subTab === "lowStock"
      ? (report?.lowStockItems ?? [])
      : subTab === "deadStock"
        ? (report?.deadStockItems ?? [])
        : (report?.products ?? []);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Filter Bar Persediaan */}
      <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-bold text-slate-600">
              Batas Barang Tidak Terjual
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {([30, 60, 90] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => onChangeDeadStockDays(days)}
                  aria-pressed={deadStockDays === days}
                  className={`min-h-10 rounded-xl border px-3.5 text-xs font-bold transition ${
                    deadStockDays === days
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-2xs"
                      : "border-slate-200 bg-surface-muted text-slate-700 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900"
                  }`}
                >
                  {days} Hari
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div className="min-w-0 flex-1 sm:flex-none">
              <label
                htmlFor="inventory-report-scope"
                className="mb-1 block text-[11px] font-bold text-slate-600"
              >
                Cakupan Cabang
              </label>
              <select
                id="inventory-report-scope"
                value={scope}
                onChange={(e) => onChangeScope(e.target.value as ReportScope)}
                className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 sm:w-auto"
              >
                <option value="CURRENT_STORE">
                  Cabang Aktif ([{storeCode}])
                </option>
                <option value="ALL_STORES">Semua Cabang (Gabungan)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>{loading ? "Memuat..." : "Muat Ulang"}</span>
            </button>
          </div>
        </div>
      </section>

      {loading && !report ? (
        <div className="rounded-2xl border border-canvas-border bg-white py-14 text-center text-xs font-semibold text-slate-600">
          Menghitung valuasi persediaan dan barang tidak terjual...
        </div>
      ) : report ? (
        <>
          {/* 4 KPI Cards Persediaan */}
          <section className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
            <div className="min-w-0 rounded-2xl bg-pine p-4 text-white shadow-sm sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#d8ede4]">
                  Total Nilai Persediaan
                </span>
                <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper text-white sm:flex">
                  <Boxes className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <div className="font-display mt-2 truncate text-lg font-extrabold tabular-nums text-white sm:mt-3 sm:text-2xl">
                {formatRupiah(report.summary.totalPositiveStockValue)}
              </div>
              <p className="mt-1 truncate text-[11px] text-[#a9d5c4] sm:text-xs">
                {report.summary.productsWithStockCount} dari{" "}
                {report.summary.totalActiveProducts} produk berstok
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-muted">
                  Stok Siap Jual
                </span>
                <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pine-tint text-pine sm:flex">
                  <Package className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <div className="font-display mt-2 truncate text-lg font-extrabold tabular-nums text-ink sm:mt-3 sm:text-2xl">
                {formatRupiah(report.summary.totalFreeStockValue)}
              </div>
              <p className="mt-1 truncate text-[11px] text-ink-muted sm:text-xs">
                Dipesan online:{" "}
                {formatRupiah(report.summary.totalReservedStockValue)}
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-muted">
                  Stok Menipis
                </span>
                <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800 sm:flex">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-1.5 sm:mt-3 sm:gap-2">
                <span className="font-display text-lg font-extrabold tabular-nums text-ink sm:text-2xl">
                  {report.summary.lowStockCount}
                </span>
                {report.summary.shortageCount > 0 && (
                  <span className="text-[11px] font-bold text-red-700 sm:text-xs">
                    ({report.summary.shortageCount} minus)
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-[11px] text-ink-muted sm:text-xs">
                Perlu pengadaan ulang segera
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-muted">
                  Modal Tidak Bergerak
                </span>
                <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper-tint text-copper-ink sm:flex">
                  <Clock3 className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <div className="font-display mt-2 truncate text-lg font-extrabold tabular-nums text-ink sm:mt-3 sm:text-2xl">
                {formatRupiah(report.summary.deadStockValue)}
              </div>
              <p className="mt-1 truncate text-[11px] text-ink-muted sm:text-xs">
                {report.summary.deadStockCount} produk (&ge;{" "}
                {report.meta.deadStockDays} hari)
              </p>
            </div>
          </section>

          {/* Sub-tab Rincian Persediaan */}
          <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
            <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface-muted p-1 sm:grid-cols-4 lg:inline-flex lg:flex-wrap">
                {(
                  [
                    {
                      id: "categories",
                      label: `Per Kategori (${report.byCategory.length})`,
                      icon: Layers,
                    },
                    {
                      id: "lowStock",
                      label: `Stok Menipis (${report.lowStockItems.length})`,
                      icon: AlertTriangle,
                    },
                    {
                      id: "deadStock",
                      label: `Tidak Terjual (${report.deadStockItems.length})`,
                      icon: Archive,
                    },
                    {
                      id: "all",
                      label: `Semua Produk (${report.products.length})`,
                      icon: Package,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = subTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSubTab(tab.id)}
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

              <span className="font-mono text-[11px] text-slate-600">
                {report.meta.storeName} · Diperbarui {report.meta.generatedAtJakarta}
              </span>
            </div>

            {subTab === "categories" ? (
              report.byCategory.length === 0 ? (
                <div className="py-10 text-center text-xs font-semibold text-slate-600">
                  Belum ada produk aktif untuk dinilai.
                </div>
              ) : (
                <>
                  {/* Kartu Mobile (< lg) */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                    {report.byCategory.map((cat) => (
                      <article
                        key={cat.category}
                        className="rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate text-xs font-extrabold text-slate-900">
                            {cat.category}
                          </h3>
                          <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-900">
                            {cat.valuePct}%
                          </span>
                        </div>
                        <div className="mt-2 font-display text-base font-extrabold tabular-nums text-slate-900">
                          {formatRupiah(cat.stockValue)}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                          <span>{cat.productCount} produk</span>
                          <span>Siap jual: {formatRupiah(cat.freeStockValue)}</span>
                          {cat.deadStockCount > 0 && (
                            <span className="font-bold text-amber-800">
                              Macet: {cat.deadStockCount} ({formatRupiah(cat.deadStockValue)})
                            </span>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>

                  {/* Tabel Desktop (lg+) */}
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full min-w-190 border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-canvas-border bg-surface-muted font-bold text-ink">
                          <th className="px-4 py-3">Kategori</th>
                          <th className="px-4 py-3 text-right">Jml Produk</th>
                          <th className="px-4 py-3 text-right">Total Nilai Persediaan</th>
                          <th className="px-4 py-3 text-right">Stok Siap Jual</th>
                          <th className="px-4 py-3 text-right">Barang Tidak Terjual</th>
                          <th className="px-4 py-3 text-right">Porsi Modal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.byCategory.map((cat) => (
                          <tr key={cat.category} className="hover:bg-slate-50/80">
                            <td className="px-4 py-3 font-bold text-slate-900">
                              {cat.category}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                              {cat.productCount}
                            </td>
                            <td className="px-4 py-3 text-right font-extrabold tabular-nums text-slate-900">
                              {formatRupiah(cat.stockValue)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                              {formatRupiah(cat.freeStockValue)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                              {cat.deadStockCount > 0 ? (
                                <span className="font-bold text-amber-800">
                                  {cat.deadStockCount} ({formatRupiah(cat.deadStockValue)})
                                </span>
                              ) : (
                                <span className="text-slate-500">0</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-emerald-800">
                              {cat.valuePct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )
            ) : activeRows.length === 0 ? (
              <div className="py-10 text-center text-xs font-semibold text-slate-600">
                {subTab === "lowStock"
                  ? "Semua stok produk berada di atas batas minimum."
                  : subTab === "deadStock"
                    ? `Tidak ada barang yang tidak terjual selama ${report.meta.deadStockDays} hari terakhir.`
                    : "Belum ada data produk aktif."}
              </div>
            ) : (
              <>
                {/* Kartu Mobile (< lg) */}
                <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                  {activeRows.map((p) => (
                    <article
                      key={p.productId}
                      className="min-w-0 rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate font-extrabold text-slate-900">
                            {p.name}
                          </h3>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                            {p.sku} · {p.category}
                          </div>
                        </div>
                        <StatusBadge row={p} />
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
                        <div>
                          <div className="text-[10px] font-bold text-slate-500">
                            Stok Tersedia
                          </div>
                          <div className="font-bold tabular-nums text-slate-900">
                            {formatQty(p.availableQty)} {p.baseUnit}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] font-bold text-slate-500">
                            Nilai Modal
                          </div>
                          <div className="font-extrabold tabular-nums text-emerald-900">
                            {formatRupiah(p.stockValue)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-600">
                        <span>Modal: {formatRupiah(p.costPrice)}</span>
                        <span>
                          {p.daysSinceLastSale === null
                            ? "Belum pernah terjual"
                            : `${p.daysSinceLastSale} hari lalu`}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Tabel Desktop (lg+) */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full min-w-225 border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-canvas-border bg-surface-muted font-bold text-ink">
                        <th className="px-3.5 py-3">Produk</th>
                        <th className="px-3.5 py-3">Kategori</th>
                        <th className="px-3.5 py-3 text-right">Fisik</th>
                        <th className="px-3.5 py-3 text-right">Dipesan</th>
                        <th className="px-3.5 py-3 text-right">Tersedia</th>
                        <th className="px-3.5 py-3 text-right">Harga Modal</th>
                        <th className="px-3.5 py-3 text-right">Nilai Persediaan</th>
                        <th className="px-3.5 py-3">Terakhir Terjual</th>
                        <th className="px-3.5 py-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeRows.map((p) => (
                        <tr key={p.productId} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-3">
                            <div className="font-bold text-slate-900">{p.name}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {p.sku}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 text-slate-700">
                            {p.category}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-700">
                            {formatQty(p.qtyOnHand)} {p.baseUnit}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-600">
                            {formatQty(p.reservedQty)}
                          </td>
                          <td className="px-3.5 py-3 text-right font-bold tabular-nums text-slate-900">
                            {formatQty(p.availableQty)} {p.baseUnit}
                          </td>
                          <td className="px-3.5 py-3 text-right tabular-nums text-slate-700">
                            {formatRupiah(p.costPrice)}
                          </td>
                          <td className="px-3.5 py-3 text-right font-extrabold tabular-nums text-slate-900">
                            {formatRupiah(p.stockValue)}
                          </td>
                          <td className="px-3.5 py-3 text-slate-600">
                            {p.daysSinceLastSale === null ? (
                              <span className="font-semibold text-amber-800">
                                Belum pernah terjual
                              </span>
                            ) : (
                              <div>
                                <div className="font-semibold text-slate-800">
                                  {p.daysSinceLastSale} hari lalu
                                </div>
                                <div className="font-mono text-[10px] text-slate-500">
                                  {p.lastSoldAtJakarta}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-3 text-center">
                            <StatusBadge row={p} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
