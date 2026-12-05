"use client";

import {
  AlertTriangle,
  CloudOff,
  CloudUpload,
  Receipt,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { OfflineSaleQueueItem } from "@/features/sync/offline-db";
import type { SaleDTO } from "@/types/pos";

interface OfflineOutboxModalProps {
  items: OfflineSaleQueueItem[];
  isOnline: boolean;
  syncing: boolean;
  canApprovePriceDrift: boolean;
  onClose: () => void;
  onSyncNow: () => void;
  onRetryFailed: (operationId: string) => void;
  onAcceptPriceDrift: (operationId: string) => void;
  onRemoveItem: (operationId: string) => void;
  onPreviewReceipt: (sale: SaleDTO) => void;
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

export function OfflineOutboxModal({
  items,
  isOnline,
  syncing,
  canApprovePriceDrift,
  onClose,
  onSyncNow,
  onRetryFailed,
  onAcceptPriceDrift,
  onRemoveItem,
  onPreviewReceipt,
}: OfflineOutboxModalProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const pendingCount = items.filter((i) => i.status === "PENDING").length;
  const failedCount = items.filter((i) => i.status === "FAILED").length;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="outbox-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
              <CloudOff className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="outbox-modal-title"
                className="text-base font-extrabold text-slate-900"
              >
                Antrean Sinkronisasi Offline ({items.length})
              </h2>
              <p className="text-xs text-slate-600">
                {pendingCount} menunggu dikirim • {failedCount} perlu peninjauan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <button
                type="button"
                disabled={!isOnline || syncing}
                onClick={onSyncNow}
                className="flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50"
              >
                <CloudUpload className="h-4 w-4" aria-hidden="true" />
                {syncing ? "Menyinkronkan..." : "Kirim Semua"}
              </button>
            )}
            <button
              type="button"
              aria-label="Tutup modal antrean offline"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {!isOnline && (
          <div className="border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs font-bold text-amber-900">
            Perangkat sedang offline. Transaksi di antrean tersimpan aman di
            IndexedDB lokal dan akan dikirim otomatis saat koneksi kembali.
          </div>
        )}

        {/* Daftar Antrean */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center">
              <CloudUpload className="mx-auto h-9 w-9 text-emerald-500" />
              <div className="mt-2 text-sm font-extrabold text-slate-800">
                Semua Transaksi Sudah Tersinkron
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Tidak ada transaksi yang tertahan di antrean lokal.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.operationId}
                  className={`rounded-xl border p-4 ${
                    item.status === "FAILED"
                      ? "border-red-200 bg-red-50/50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {item.localReceiptNumber}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                            item.errorCode === "PRICE_DRIFT"
                              ? "bg-amber-200 text-amber-900"
                              : item.status === "FAILED"
                                ? "bg-red-100 text-red-700"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {item.errorCode === "PRICE_DRIFT"
                            ? "SELISIH HARGA OFFLINE"
                            : item.status === "FAILED"
                              ? "DITOLAK SERVER"
                              : "MENUNGGU SYNC"}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        {item.createdAtJakarta} •{" "}
                        {item.previewSale.items.length} item •{" "}
                        {item.previewSale.payments
                          .map((p) => p.paymentMethod)
                          .join(" + ")}
                      </div>
                      {item.priceDrift?.hasPriceDrift && (
                        <div className="mt-1.5 space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                          <div className="font-extrabold">
                            Struk Offline:{" "}
                            {formatRupiah(item.priceDrift.clientGrandTotal)} →
                            Harga Server:{" "}
                            {formatRupiah(item.priceDrift.serverGrandTotal)}
                          </div>
                          {item.priceDrift.changedItems.length > 0 && (
                            <ul className="space-y-0.5 text-[10px] text-amber-900">
                              {item.priceDrift.changedItems.map((ci) => (
                                <li key={`${ci.productId}-${ci.unitName}`}>
                                  • {ci.productName} ({ci.unitName}):{" "}
                                  {formatRupiah(ci.clientUnitPrice)} →{" "}
                                  <strong>
                                    {formatRupiah(ci.serverUnitPrice)}
                                  </strong>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                      {item.lastError && (
                        <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-red-100/80 px-2.5 py-1.5 text-[11px] font-bold text-red-800">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{item.lastError}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <div className="text-sm font-extrabold text-slate-900">
                        {formatRupiah(item.previewSale.grandTotal)}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPreviewReceipt(item.previewSale)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50"
                        >
                          <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                          Struk
                        </button>
                        {item.status === "FAILED" &&
                          item.errorCode === "PRICE_DRIFT" &&
                          Number(item.priceDrift?.deltaAmount ?? 0) > 0 &&
                          (canApprovePriceDrift ? (
                            <button
                              type="button"
                              disabled={!isOnline || syncing}
                              onClick={() =>
                                onAcceptPriceDrift(item.operationId)
                              }
                              className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-amber-700 px-3 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                            >
                              Sesuaikan Harga Offline
                            </button>
                          ) : (
                            <span className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-amber-50 px-3 text-[11px] font-bold text-amber-900">
                              Perlu persetujuan OWNER/ADMIN
                            </span>
                          ))}
                        {item.status === "FAILED" &&
                          item.errorCode === "PRICE_DRIFT" &&
                          Number(item.priceDrift?.deltaAmount ?? 0) < 0 && (
                            <span className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-amber-50 px-3 text-[11px] font-bold text-amber-900">
                              Harga server turun, perlu rekonsiliasi manual
                            </span>
                          )}
                        {item.status === "FAILED" && (
                          <button
                            type="button"
                            disabled={!isOnline || syncing}
                            onClick={() => onRetryFailed(item.operationId)}
                            className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Coba Ulang
                          </button>
                        )}
                        {confirmDeleteId === item.operationId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onRemoveItem(item.operationId);
                              }}
                              className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-red-600 px-3 text-xs font-extrabold text-white hover:bg-red-700"
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Yakin Hapus?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId(item.operationId)
                            }
                            title="Hapus dari antrean lokal"
                            className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700 hover:bg-red-50"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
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
