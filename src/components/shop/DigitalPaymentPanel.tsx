"use client";

import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  QrCode,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { PaymentTransactionDTO } from "@/types/o2o";

interface DigitalPaymentPanelProps {
  orderNumber: string;
  token: string | null;
  payment: PaymentTransactionDTO;
  onPaymentUpdated: () => void;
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

function formatCountdown(msLeft: number): string {
  const totalSec = Math.max(0, Math.floor(msLeft / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function DigitalPaymentPanel({
  orderNumber,
  token,
  payment,
  onPaymentUpdated,
}: DigitalPaymentPanelProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [msLeft, setMsLeft] = useState(() =>
    Math.max(0, new Date(payment.expiresAt).getTime() - Date.now()),
  );
  const [copiedVa, setCopiedVa] = useState(false);
  const [simulating, setSimulating] = useState<"PAID" | "EXPIRE" | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (payment.channel === "QRIS" && payment.qrString) {
      QRCode.toDataURL(payment.qrString, {
        width: 240,
        margin: 1,
        color: { dark: "#0b3b2e", light: "#ffffff" },
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl(null);
        });
    } else {
      setQrDataUrl(null);
    }
    return () => {
      active = false;
    };
  }, [payment.channel, payment.qrString]);

  useEffect(() => {
    if (payment.status !== "PENDING") return;
    const expiryMs = new Date(payment.expiresAt).getTime();
    const timer = window.setInterval(() => {
      const next = Math.max(0, expiryMs - Date.now());
      setMsLeft(next);
      if (next === 0) {
        window.clearInterval(timer);
        onPaymentUpdated();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [payment.status, payment.expiresAt, onPaymentUpdated]);

  async function handleCopyVa() {
    if (!payment.vaNumber) return;
    try {
      await navigator.clipboard.writeText(payment.vaNumber);
      setCopiedVa(true);
      window.setTimeout(() => setCopiedVa(false), 2000);
    } catch {
      // Abaikan jika clipboard tidak tersedia
    }
  }

  async function handleSimulate(action: "PAID" | "EXPIRE") {
    setSimulating(action);
    setSimError(null);
    try {
      const qs = token ? `?t=${encodeURIComponent(token)}` : "";
      const res = await fetch(
        `/api/public/orders/${encodeURIComponent(orderNumber)}/payment/simulate${qs}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setSimError(json?.message ?? "Simulasi pembayaran gagal.");
        return;
      }
      onPaymentUpdated();
    } catch {
      setSimError("Gagal terhubung ke server.");
    } finally {
      setSimulating(null);
    }
  }

  if (payment.status === "PAID") {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-950">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>Pembayaran Digital Terverifikasi Lunas</span>
          </div>
          <span className="rounded-md bg-emerald-700 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
            {payment.bankCode ? `VA ${payment.bankCode}` : "QRIS"}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-emerald-900">
          <span>Total: {formatRupiah(payment.grossAmount)}</span>
          {payment.paidAtJakarta && <span>Waktu: {payment.paidAtJakarta}</span>}
          {payment.providerTransactionId && (
            <span className="font-mono">Ref: {payment.providerTransactionId}</span>
          )}
        </div>
      </section>
    );
  }

  if (payment.status === "EXPIRED" || payment.status === "FAILED") {
    return (
      <section className="rounded-2xl border border-red-200 bg-red-50/70 p-4 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-extrabold text-red-900">
          <XCircle className="h-4 w-4 text-red-700" />
          <span>
            {payment.status === "EXPIRED"
              ? "Tagihan Pembayaran Telah Kedaluwarsa"
              : "Pembayaran Digital Dibatalkan"}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-red-800">
          Pesanan otomatis dibatalkan dan stok dikembalikan. Silakan buat
          pesanan baru di etalase toko.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine-tint text-pine">
            {payment.channel === "QRIS" ? (
              <QrCode className="h-5 w-5" aria-hidden="true" />
            ) : (
              <CreditCard className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h2 className="font-display text-sm font-extrabold text-ink">
              {payment.channel === "QRIS"
                ? "Pembayaran QRIS Dinamis"
                : `Virtual Account ${payment.bankCode ?? "Bank"}`}
            </h2>
            <p className="text-[11px] text-ink-muted">
              Verifikasi otomatis setelah pembayaran diterima
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-1.5 font-mono text-xs font-extrabold text-amber-950">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sisa {formatCountdown(msLeft)}</span>
        </div>
      </div>

      <div className="mt-4 flex flex-col items-center gap-3 text-center">
        <div>
          <div className="text-[11px] font-bold text-slate-600">
            Total Tagihan
          </div>
          <div className="font-display text-2xl font-extrabold tabular-nums text-pine">
            {formatRupiah(payment.grossAmount)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Batas bayar: {payment.expiresAtJakarta}
          </div>
        </div>

        {payment.channel === "QRIS" && qrDataUrl && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
            <Image
              src={qrDataUrl}
              alt={`QRIS pembayaran ${orderNumber}`}
              width={200}
              height={200}
              unoptimized
              className="h-48 w-48"
            />
            <div className="mt-1.5 text-[11px] font-semibold text-slate-600">
              Pindai QRIS dengan aplikasi bank atau e-wallet Anda
            </div>
          </div>
        )}

        {payment.vaNumber && (
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-surface-muted p-3.5">
            <div className="text-[11px] font-bold text-slate-600">
              Nomor Virtual Account {payment.bankCode}
            </div>
            <div className="mt-1 flex items-center justify-center gap-2">
              <span className="font-mono text-lg font-extrabold tracking-wider text-ink">
                {payment.vaNumber}
              </span>
              <button
                type="button"
                onClick={handleCopyVa}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedVa ? "Disalin!" : "Salin"}</span>
              </button>
            </div>
          </div>
        )}

        {payment.canSimulateDev && (
          <div className="mt-2 w-full rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-3 text-left text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-amber-950">
              <ShieldCheck className="h-4 w-4 text-amber-700" />
              <span>Simulator Pembayaran (Mode Development Lokal)</span>
            </div>
            <p className="mt-0.5 text-[11px] text-amber-900">
              Uji alur webhook verifikasi SHA-512 dan auto-expire secara
              langsung tanpa akun Payment Gateway.
            </p>
            {simError && (
              <p role="alert" className="mt-1.5 text-[11px] font-bold text-red-700">
                {simError}
              </p>
            )}
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={simulating !== null}
                onClick={() => void handleSimulate("PAID")}
                className="min-h-10 rounded-xl bg-pine px-4 text-xs font-bold text-white hover:bg-pine-deep disabled:opacity-50"
              >
                {simulating === "PAID"
                  ? "Memproses..."
                  : "Simulasikan Bayar Lunas"}
              </button>
              <button
                type="button"
                disabled={simulating !== null}
                onClick={() => void handleSimulate("EXPIRE")}
                className="min-h-10 rounded-xl border border-red-300 bg-white px-4 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {simulating === "EXPIRE"
                  ? "Memproses..."
                  : "Simulasikan Kedaluwarsa"}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
