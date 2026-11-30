"use client";

import {
  Clock,
  PauseCircle,
  Play,
  ShoppingCart,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect } from "react";
import type { HeldCartRecord } from "@/features/pos/held-carts";

interface HeldCartsModalProps {
  heldCarts: HeldCartRecord[];
  hasActiveCart: boolean;
  onClose: () => void;
  onResume: (record: HeldCartRecord) => void;
  onDelete: (id: string) => void;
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

export function HeldCartsModal({
  heldCarts,
  hasActiveCart,
  onClose,
  onResume,
  onDelete,
}: HeldCartsModalProps) {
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
      aria-labelledby="held-carts-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
              <PauseCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="held-carts-title"
                className="text-base font-extrabold text-slate-900"
              >
                Keranjang Diparkir ({heldCarts.length})
              </h2>
              <p className="text-xs text-slate-600">
                Panggil kembali keranjang grosir yang ditunda dalam 1 klik.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup daftar keranjang diparkir"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {hasActiveCart && heldCarts.length > 0 && (
          <div className="border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs font-semibold text-amber-900">
            Keranjang aktif saat ini berisi barang. Saat Anda klik{" "}
            <strong>Lanjutkan</strong>, keranjang aktif akan otomatis diparkir
            terlebih dahulu agar tidak hilang.
          </div>
        )}

        {/* Daftar */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {heldCarts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center">
              <ShoppingCart
                aria-hidden="true"
                className="mx-auto h-8 w-8 text-slate-500"
              />
              <div className="mt-2 text-sm font-bold text-slate-700">
                Belum ada keranjang yang diparkir
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Klik tombol <strong>Parkir</strong> di panel keranjang (atau
                tekan <strong>F8</strong>) untuk menunda belanja sementara.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {heldCarts.map((record) => (
                <div
                  key={record.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-emerald-300"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {record.label}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        {record.itemCount} baris
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {record.heldAtJakarta}
                      </span>
                      {record.customerName && (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <Users className="h-3.5 w-3.5" />
                          {record.customerName}
                        </span>
                      )}
                    </div>
                    {record.notes && (
                      <div className="text-[11px] italic text-slate-500">
                        Catatan: {record.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-right">
                      <div className="text-sm font-extrabold tabular-nums text-emerald-800">
                        {formatRupiah(record.estimatedTotal)}
                      </div>
                      <div className="text-xs text-slate-600">
                        Estimasi total
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onResume(record)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-800"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Lanjutkan
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(record.id)}
                      aria-label={`Hapus keranjang diparkir ${record.label}`}
                      title="Hapus keranjang diparkir"
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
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
