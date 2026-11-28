"use client";

import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Printer,
  RotateCcw,
  X,
} from "lucide-react";
import { useState } from "react";
import type { SaleDTO } from "@/types/pos";

interface ReceiptModalProps {
  sale: SaleDTO;
  tenantName: string;
  canVoid: boolean;
  onClose: () => void;
  onVoided?: (updated: SaleDTO) => void;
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
    ? String(num)
    : num.toFixed(3).replace(/\.?0+$/, "");
}

const PAYMENT_LABELS: Record<string, string> = {
  CASH: "Tunai",
  QRIS: "QRIS",
  TRANSFER: "Transfer",
};

export function ReceiptModal({
  sale,
  tenantName,
  canVoid,
  onClose,
  onVoided,
}: ReceiptModalProps) {
  const [showVoidForm, setShowVoidForm] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVoid() {
    setError(null);
    if (voidReason.trim().length < 3) {
      setError("Masukkan alasan pembatalan minimal 3 karakter.");
      return;
    }

    setVoiding(true);
    try {
      const res = await fetch(`/api/sales/${sale.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message ?? "Gagal membatalkan transaksi.");
        return;
      }
      setShowVoidForm(false);
      onVoided?.(json.data);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header Modal */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 print:hidden">
          <div className="flex items-center gap-2">
            {sale.status === "VOIDED" ? (
              <Ban className="h-5 w-5 text-red-600" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            )}
            <h2 className="text-base font-extrabold text-slate-900">
              {sale.status === "VOIDED"
                ? "Struk Dibatalkan (VOID)"
                : "Struk Penjualan"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Area Struk Thermal (Siap Cetak) */}
        <div className="overflow-y-auto px-5 py-4">
          {sale.hasStockShortage && sale.status !== "VOIDED" && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800 print:hidden">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Sebagian item terjual melewati stok tercatat (stok menjadi
                minus). Lakukan penyesuaian stok di menu Produk &amp; Stok.
              </span>
            </div>
          )}

          <div
            id="printable-receipt"
            className="rounded-xl border border-dashed border-slate-300 bg-white p-4 font-mono text-xs text-slate-900"
          >
            {/* Identitas Toko */}
            <div className="border-b border-dashed border-slate-300 pb-3 text-center">
              <div className="text-sm font-extrabold uppercase tracking-wide">
                {tenantName}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-600">
                [{sale.storeCode}] {sale.storeName}
              </div>
              {sale.status === "VOIDED" && (
                <div className="mt-1.5 inline-block rounded bg-red-100 px-2 py-0.5 text-[11px] font-extrabold text-red-700">
                  *** DIBATALKAN / VOID ***
                </div>
              )}
            </div>

            {/* Info Transaksi */}
            <div className="space-y-1 border-b border-dashed border-slate-300 py-2.5 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">No. Struk</span>
                <span className="font-bold">{sale.receiptNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Tanggal</span>
                <span>{sale.soldAtJakarta}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Kasir</span>
                <span>{sale.cashierName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Terminal</span>
                <span>
                  {sale.deviceCode} ({sale.deviceName})
                </span>
              </div>
              {sale.customerName && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Pelanggan</span>
                  <span className="font-bold">{sale.customerName}</span>
                </div>
              )}
            </div>

            {/* Daftar Item */}
            <div className="space-y-2 border-b border-dashed border-slate-300 py-2.5">
              {sale.items.map((item) => (
                <div key={item.id}>
                  <div className="font-bold text-slate-900">
                    {item.productNameSnapshot}
                  </div>
                  <div className="flex justify-between gap-2 text-[11px] text-slate-700">
                    <span>
                      {formatQty(item.qty)} {item.unitNameSnapshot} ×{" "}
                      {formatRupiah(item.unitPriceSnapshot)}
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatRupiah(item.lineTotal)}
                    </span>
                  </div>
                  {Number(item.discountAmount) > 0 && (
                    <div className="text-[10px] text-emerald-700">
                      Diskon item: -{formatRupiah(item.discountAmount)}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Ringkasan Nominal */}
            <div className="space-y-1 border-b border-dashed border-slate-300 py-2.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span>{formatRupiah(sale.subtotal)}</span>
              </div>
              {Number(sale.discountTotal) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Diskon Transaksi</span>
                  <span>-{formatRupiah(sale.discountTotal)}</span>
                </div>
              )}
              {Number(sale.taxTotal) > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">Pajak</span>
                  <span>{formatRupiah(sale.taxTotal)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-sm font-extrabold text-slate-950">
                <span>TOTAL</span>
                <span>{formatRupiah(sale.grandTotal)}</span>
              </div>
            </div>

            {/* Pembayaran & Kembalian */}
            <div className="space-y-1 py-2.5 text-[11px]">
              {sale.payments.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span className="text-slate-600">
                    Bayar ({PAYMENT_LABELS[p.paymentMethod] ?? p.paymentMethod}
                    {p.referenceNo ? ` #${p.referenceNo}` : ""})
                  </span>
                  <span>{formatRupiah(p.amount)}</span>
                </div>
              ))}
              <div className="flex justify-between pt-1 text-xs font-extrabold text-emerald-700">
                <span>Kembalian</span>
                <span>{formatRupiah(sale.changeTotal)}</span>
              </div>
            </div>

            {sale.notes && (
              <div className="border-t border-dashed border-slate-300 pt-2 text-[10px] text-slate-600">
                Catatan: {sale.notes}
              </div>
            )}

            <div className="mt-3 border-t border-dashed border-slate-300 pt-2.5 text-center text-[10px] text-slate-500">
              Terima kasih telah berbelanja!
            </div>
          </div>

          {/* Form Void Khusus OWNER/ADMIN */}
          {showVoidForm && (
            <div className="mt-4 space-y-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3.5 print:hidden">
              <div className="text-xs font-bold text-red-800">
                Konfirmasi Pembatalan Transaksi (Void)
              </div>
              <p className="text-[11px] text-red-700">
                Stok barang yang terjual akan dikembalikan secara otomatis ke
                outlet {sale.storeCode}.
              </p>
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Contoh: Salah input jumlah / pembeli batal"
                className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-500 focus:outline-none"
              />
              {error && (
                <div className="text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowVoidForm(false);
                    setError(null);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={voiding}
                  onClick={handleVoid}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {voiding ? "Memproses..." : "Ya, Batalkan Transaksi"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Aksi */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 print:hidden">
          <div>
            {canVoid && sale.status !== "VOIDED" && !showVoidForm && (
              <button
                type="button"
                onClick={() => setShowVoidForm(true)}
                className="flex min-h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700 transition hover:bg-red-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Void
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
            >
              <Printer className="h-4 w-4" />
              Cetak Struk
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition hover:bg-emerald-700"
            >
              Selesai
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
