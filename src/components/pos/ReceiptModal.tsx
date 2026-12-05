"use client";

import Decimal from "decimal.js";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  PackageCheck,
  Printer,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { SupervisorPinModal } from "@/components/pos/SupervisorPinModal";
import { isValidDecimalString, MAX_QTY_VALUE } from "@/lib/decimal-schema";
import type { PaymentMethod } from "@/types/enums";
import type { SaleDTO } from "@/types/pos";

interface ReceiptModalProps {
  sale: SaleDTO;
  tenantName: string;
  tenantTagline?: string | null;
  receiptAddress?: string | null;
  receiptPhone?: string | null;
  receiptFooter?: string | null;
  showStoreContact?: boolean;
  onlineShopPath?: string | null;
  canVoid: boolean;
  requireSupervisorPin?: boolean;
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
  tenantTagline,
  receiptAddress,
  receiptPhone,
  receiptFooter,
  showStoreContact = true,
  onlineShopPath = null,
  canVoid,
  requireSupervisorPin = false,
  onClose,
  onVoided,
}: ReceiptModalProps) {
  const [activeAction, setActiveAction] = useState<"NONE" | "VOID" | "RETURN">(
    "NONE",
  );
  const [pendingPinScope, setPendingPinScope] = useState<
    "VOID" | "RETURN" | null
  >(null);
  const [includeShopQr, setIncludeShopQr] = useState(Boolean(onlineShopPath));
  const [shopQrDataUrl, setShopQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    setIncludeShopQr(Boolean(onlineShopPath));
  }, [onlineShopPath]);

  useEffect(() => {
    let active = true;
    async function renderReceiptQr() {
      if (!onlineShopPath || !includeShopQr || typeof window === "undefined") {
        setShopQrDataUrl(null);
        return;
      }
      try {
        const fullUrl = `${window.location.origin}${onlineShopPath}`;
        const url = await QRCode.toDataURL(fullUrl, {
          width: 192,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#000000", light: "#ffffff" },
        });
        if (active) setShopQrDataUrl(url);
      } catch {
        if (active) setShopQrDataUrl(null);
      }
    }
    void renderReceiptQr();
    return () => {
      active = false;
    };
  }, [onlineShopPath, includeShopQr]);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);

  // State form Retur Sebagian
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({});
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>("CASH");
  const [returnReason, setReturnReason] = useState("");
  const [returning, setReturning] = useState(false);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingPinScope) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, pendingPinScope]);

  const returnableItems = useMemo(
    () => sale.items.filter((item) => Number(item.remainingQty) > 0),
    [sale.items],
  );

  const hasReturns = sale.returns.length > 0 || Number(sale.returnedTotal) > 0;
  const canReturn =
    canVoid && sale.status !== "VOIDED" && returnableItems.length > 0;
  const canFullVoid =
    canVoid && sale.status !== "VOIDED" && sale.returns.length === 0;

  // Estimasi nominal pengembalian live saat user mengisi qty retur
  const estimatedRefundPreview = useMemo(() => {
    const saleSubtotal = new Decimal(sale.subtotal || 0);
    const saleGrandTotal = new Decimal(sale.grandTotal || 0);
    const saleDeliveryFee = new Decimal(sale.deliveryFee || 0);
    const merchandiseGrand = Decimal.max(
      new Decimal(0),
      saleGrandTotal.minus(saleDeliveryFee),
    );
    const prevReturned = new Decimal(sale.returnedTotal || 0);
    const scale = saleSubtotal.gt(0)
      ? merchandiseGrand.div(saleSubtotal)
      : new Decimal(1);

    let total = new Decimal(0);
    let selectedCount = 0;

    for (const item of returnableItems) {
      const raw = returnQtys[item.id];
      if (!raw || Number.isNaN(Number(raw)) || Number(raw) <= 0) continue;
      selectedCount++;
      const reqQty = new Decimal(raw);
      const origQty = new Decimal(item.qty || 1);
      const lineTotal = new Decimal(item.lineTotal || 0);
      const estLine = origQty.gt(0)
        ? lineTotal.div(origQty).mul(scale).mul(reqQty)
        : new Decimal(0);
      total = total.plus(estLine.toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
    }

    const maxRefund = Decimal.max(
      new Decimal(0),
      merchandiseGrand.minus(prevReturned),
    );
    return {
      selectedCount,
      amount: Decimal.min(total, maxRefund).toDecimalPlaces(2),
    };
  }, [
    returnQtys,
    returnableItems,
    sale.subtotal,
    sale.grandTotal,
    sale.deliveryFee,
    sale.returnedTotal,
  ]);

  async function executeVoid(supervisorApprovalToken?: string) {
    setVoiding(true);
    try {
      const res = await fetch(`/api/sales/${sale.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: voidReason.trim(),
          ...(supervisorApprovalToken ? { supervisorApprovalToken } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.code === "SUPERVISOR_PIN_REQUIRED") {
          setPendingPinScope("VOID");
          return;
        }
        setError(json.message ?? "Gagal membatalkan transaksi.");
        return;
      }
      setActiveAction("NONE");
      setVoidReason("");
      onVoided?.(json.data);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setVoiding(false);
    }
  }

  async function handleVoid() {
    setError(null);
    if (voidReason.trim().length < 3) {
      setError("Masukkan alasan pembatalan minimal 3 karakter.");
      return;
    }

    if (requireSupervisorPin) {
      setPendingPinScope("VOID");
      return;
    }

    await executeVoid();
  }

  function validateReturnItems() {
    const selectedItems = returnableItems
      .map((item) => ({
        saleItemId: item.id,
        qty: (returnQtys[item.id] ?? "").trim(),
        maxQty: new Decimal(item.remainingQty),
        name: item.productNameSnapshot,
      }))
      .filter((x) => x.qty !== "" && x.qty !== "0");

    if (selectedItems.length === 0) {
      setError("Masukkan kuantitas minimal 1 barang yang akan diretur.");
      return null;
    }

    for (const item of selectedItems) {
      if (
        !isValidDecimalString(item.qty, {
          maxDecimals: 3,
          max: MAX_QTY_VALUE,
        })
      ) {
        setError(
          `Kuantitas retur untuk "${item.name}" tidak valid (angka > 0, maksimal 3 angka desimal).`,
        );
        return null;
      }
      const reqDec = new Decimal(item.qty);
      if (reqDec.gt(item.maxQty)) {
        setError(
          `Kuantitas retur "${item.name}" melebihi sisa (${formatQty(item.maxQty.toFixed(3))}).`,
        );
        return null;
      }
    }

    if (returnReason.trim().length < 3) {
      setError("Masukkan alasan retur minimal 3 karakter.");
      return null;
    }

    return selectedItems;
  }

  async function executePartialReturn(supervisorApprovalToken?: string) {
    const selectedItems = validateReturnItems();
    if (!selectedItems) return;

    setReturning(true);
    try {
      const res = await fetch(`/api/sales/${sale.id}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: selectedItems.map((i) => ({
            saleItemId: i.saleItemId,
            qty: i.qty,
          })),
          refundMethod,
          reason: returnReason.trim(),
          ...(supervisorApprovalToken ? { supervisorApprovalToken } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.code === "SUPERVISOR_PIN_REQUIRED") {
          setPendingPinScope("RETURN");
          return;
        }
        setError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal memproses retur barang.",
        );
        return;
      }

      setActiveAction("NONE");
      setReturnQtys({});
      setReturnReason("");
      onVoided?.(json.data.sale);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setReturning(false);
    }
  }

  async function handlePartialReturn() {
    setError(null);
    const selectedItems = validateReturnItems();
    if (!selectedItems) return;

    if (requireSupervisorPin) {
      setPendingPinScope("RETURN");
      return;
    }

    await executePartialReturn();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header Modal */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 print:hidden">
          <div className="flex items-center gap-2">
            {sale.status === "VOIDED" ? (
              <Ban className="h-5 w-5 text-red-600" aria-hidden="true" />
            ) : sale.status === "PARTIAL_RETURN" ? (
              <Undo2 className="h-5 w-5 text-amber-700" aria-hidden="true" />
            ) : (
              <CheckCircle2
                className="h-5 w-5 text-emerald-700"
                aria-hidden="true"
              />
            )}
            <h2
              id="receipt-modal-title"
              className="text-base font-extrabold text-slate-900"
            >
              {sale.status === "VOIDED"
                ? "Struk Dibatalkan (VOID)"
                : sale.status === "PARTIAL_RETURN"
                  ? "Struk Penjualan (Ada Retur)"
                  : "Struk Penjualan"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal struk"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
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
              {tenantTagline && (
                <div className="mt-0.5 text-[10px] font-semibold text-slate-600">
                  {tenantTagline}
                </div>
              )}
              <div className="mt-0.5 text-[11px] font-semibold text-slate-700">
                [{sale.storeCode}] {sale.storeName}
              </div>
              {showStoreContact && receiptAddress && (
                <div className="mt-0.5 text-[10px] leading-snug text-slate-600">
                  {receiptAddress}
                </div>
              )}
              {showStoreContact && receiptPhone && (
                <div className="mt-0.5 text-[10px] text-slate-600">
                  Telp/WA: {receiptPhone}
                </div>
              )}
              {sale.status === "VOIDED" && (
                <div className="mt-1.5 inline-block rounded bg-red-100 px-2 py-0.5 text-[11px] font-extrabold text-red-700">
                  *** DIBATALKAN / VOID ***
                </div>
              )}
              {sale.status === "PARTIAL_RETURN" && (
                <div className="mt-1.5 inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-800">
                  *** RETUR SEBAGIAN ***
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
                  {Number(item.returnedQty) > 0 && (
                    <div className="text-[10px] font-bold text-amber-700">
                      Diretur: {formatQty(item.returnedQty)}{" "}
                      {item.unitNameSnapshot}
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
              {Number(sale.deliveryFee || 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">Ongkos Kirim</span>
                  <span>{formatRupiah(sale.deliveryFee)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-sm font-extrabold text-slate-950">
                <span>TOTAL AWAL</span>
                <span>{formatRupiah(sale.grandTotal)}</span>
              </div>
              {hasReturns && (
                <>
                  <div className="flex justify-between text-amber-700">
                    <span>Total Retur</span>
                    <span>-{formatRupiah(sale.returnedTotal)}</span>
                  </div>
                  <div className="flex justify-between border-t border-dashed border-slate-200 pt-1 text-sm font-extrabold text-emerald-800">
                    <span>TOTAL BERSIH</span>
                    <span>{formatRupiah(sale.netGrandTotal)}</span>
                  </div>
                </>
              )}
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

            <div className="mt-3 border-t border-dashed border-slate-300 pt-2.5 text-center text-[10px] leading-relaxed text-slate-600">
              {receiptFooter?.trim() || "Terima kasih telah berbelanja!"}
            </div>

            {onlineShopPath && includeShopQr && shopQrDataUrl && (
              <div className="mt-2.5 border-t border-dashed border-slate-300 pt-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-900">
                  Pesan Ulang Online dari HP:
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={shopQrDataUrl}
                  alt="QR Code pesan online toko"
                  className="mx-auto mt-1.5 h-24 w-24 object-contain"
                />
                <div className="mt-1 font-mono text-[9px] font-bold break-all text-slate-800">
                  {onlineShopPath}
                </div>
              </div>
            )}
          </div>

          {onlineShopPath && (
            <label className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 print:hidden">
              <input
                type="checkbox"
                checked={includeShopQr}
                onChange={(e) => setIncludeShopQr(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-emerald-700"
              />
              <span>Cetak QR Etalase Toko Online di bagian bawah struk</span>
            </label>
          )}

          {/* Riwayat Retur pada Struk Ini */}
          {sale.returns.length > 0 && (
            <div className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 print:hidden">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                <PackageCheck className="h-4 w-4 text-amber-700" />
                <span>Riwayat Retur ({sale.returns.length})</span>
              </div>
              <div className="space-y-2">
                {sale.returns.map((ret) => (
                  <div
                    key={ret.id}
                    className="rounded-lg border border-amber-200/80 bg-white p-2.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-extrabold text-slate-900">
                        {ret.returnNumber}
                      </span>
                      <span className="font-extrabold text-amber-800">
                        -{formatRupiah(ret.refundTotal)} (
                        {PAYMENT_LABELS[ret.refundMethod] ?? ret.refundMethod})
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      {ret.returnedAtJakarta} • Oleh {ret.processedByName}
                    </div>
                    <div className="mt-1 space-y-0.5 text-slate-700">
                      {ret.items.map((ri) => (
                        <div key={ri.id} className="flex justify-between">
                          <span>
                            {ri.productNameSnapshot} ({formatQty(ri.qty)}{" "}
                            {ri.unitNameSnapshot})
                          </span>
                          <span className="font-semibold">
                            {formatRupiah(ri.refundAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-1 text-[10px] italic text-slate-600">
                      Alasan: {ret.reason}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Form Retur Sebagian Khusus OWNER/ADMIN */}
          {activeAction === "RETURN" && (
            <div className="mt-4 space-y-3 rounded-xl border border-amber-300 bg-amber-50/70 p-4 print:hidden">
              <div>
                <div className="text-xs font-extrabold text-amber-900">
                  Retur Sebagian Barang (Partial Return)
                </div>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  Isi jumlah barang yang dikembalikan. Stok akan otomatis masuk
                  kembali ke cabang {sale.storeCode} dan laporan omzet/laba akan
                  disesuaikan.
                </p>
              </div>

              <div className="space-y-2">
                {returnableItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-slate-900">
                        {item.productNameSnapshot}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Sisa bisa diretur:{" "}
                        <strong>
                          {formatQty(item.remainingQty)} {item.unitNameSnapshot}
                        </strong>{" "}
                        • {formatRupiah(item.unitPriceSnapshot)}/
                        {item.unitNameSnapshot}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          aria-label={`Jumlah retur ${item.productNameSnapshot}`}
                          min="0"
                          max={item.remainingQty}
                          step="any"
                          placeholder="0"
                          value={returnQtys[item.id] ?? ""}
                          onChange={(e) =>
                            setReturnQtys((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          className="h-11 w-20 rounded-xl border border-slate-300 bg-white px-2 text-center text-xs font-extrabold text-slate-900 focus:border-amber-700"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setReturnQtys((prev) => ({
                              ...prev,
                              [item.id]: formatQty(item.remainingQty),
                            }))
                          }
                          className="min-h-11 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
                        >
                          Semua
                        </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="return-refund-method"
                    className="mb-1 block text-xs font-bold text-slate-700"
                  >
                    Metode Pengembalian Dana
                  </label>
                  <select
                    id="return-refund-method"
                    value={refundMethod}
                    onChange={(e) =>
                      setRefundMethod(e.target.value as PaymentMethod)
                    }
                    className="min-h-11 w-full rounded-xl border border-amber-300 bg-white px-2.5 text-xs font-bold text-slate-800 focus:border-amber-700"
                  >
                    <option value="CASH">Tunai (Kurangi Laci Shift)</option>
                    <option value="TRANSFER">Transfer Bank</option>
                    <option value="QRIS">QRIS / E-Wallet</option>
                  </select>
                </div>
                <div className="flex flex-col justify-center rounded-xl border border-amber-200 bg-white px-3 py-2">
                  <span className="text-xs font-bold text-slate-600">
                    Estimasi Pengembalian
                  </span>
                  <span className="text-sm font-extrabold tabular-nums text-amber-900">
                    {formatRupiah(estimatedRefundPreview.amount.toFixed(2))}
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="return-reason-input"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Alasan Retur *
                </label>
                <input
                  id="return-reason-input"
                  type="text"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="Contoh: 2 dus kemasan penyok atau salah kirim varian"
                  className="min-h-11 w-full rounded-xl border border-amber-300 bg-white px-3 text-xs text-slate-900 focus:border-amber-700"
                />
              </div>

              {error && (
                <div role="alert" className="text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveAction("NONE");
                    setError(null);
                  }}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={returning || estimatedRefundPreview.selectedCount === 0}
                  onClick={handlePartialReturn}
                  className="min-h-11 rounded-xl bg-amber-700 px-4 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                >
                  {returning ? "Memproses Retur..." : "Simpan Retur Barang"}
                </button>
              </div>
            </div>
          )}

          {/* Form Void Khusus OWNER/ADMIN */}
          {activeAction === "VOID" && (
            <div className="mt-4 space-y-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3.5 print:hidden">
              <div className="text-xs font-bold text-red-800">
                Konfirmasi Pembatalan Transaksi (Void Penuh)
              </div>
              <p className="text-xs text-red-700">
                Seluruh stok barang yang terjual akan dikembalikan secara
                otomatis ke outlet {sale.storeCode}.
              </p>
              <label htmlFor="void-reason-input" className="sr-only">
                Alasan pembatalan transaksi
              </label>
              <input
                id="void-reason-input"
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Contoh: Salah input jumlah atau pembeli batal"
                className="min-h-11 w-full rounded-xl border border-red-300 bg-white px-3 text-xs text-slate-900 focus:border-red-600"
              />
              {error && (
                <div role="alert" className="text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveAction("NONE");
                    setError(null);
                  }}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={voiding}
                  onClick={handleVoid}
                  className="min-h-11 rounded-xl bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {voiding ? "Memproses..." : "Ya, Batalkan Transaksi"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Aksi */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            {canReturn && activeAction === "NONE" && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setActiveAction("RETURN");
                }}
                className="flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Retur Barang
              </button>
            )}
            {canFullVoid && activeAction === "NONE" && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setActiveAction("VOID");
                }}
                className="flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-bold text-red-700 transition hover:bg-red-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Void
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Cetak Struk
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white transition hover:bg-emerald-800"
            >
              Selesai
            </button>
          </div>
        </div>
      </div>

      {pendingPinScope && (
        <SupervisorPinModal
          scope={pendingPinScope}
          title={
            pendingPinScope === "VOID"
              ? `Batalkan Struk ${sale.receiptNumber}`
              : `Retur Barang Struk ${sale.receiptNumber}`
          }
          description={
            pendingPinScope === "VOID"
              ? "Pembatalan transaksi (Void) oleh kasir memerlukan persetujuan PIN 6 digit dari OWNER atau ADMIN."
              : "Proses retur sebagian barang oleh kasir memerlukan persetujuan PIN 6 digit dari OWNER atau ADMIN."
          }
          onClose={() => setPendingPinScope(null)}
          onApproved={async (approval) => {
            const scope = pendingPinScope;
            setPendingPinScope(null);
            if (scope === "VOID") {
              await executeVoid(approval.approvalToken);
            } else {
              await executePartialReturn(approval.approvalToken);
            }
          }}
        />
      )}
    </div>
  );
}
