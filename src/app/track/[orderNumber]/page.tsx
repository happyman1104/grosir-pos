"use client";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  MessageCircle,
  Package,
  RefreshCw,
  ShoppingBag,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";
import {
  getOnlineOrderStatusLabel,
  normalizeWhatsappNumber,
} from "@/features/o2o/calculations";
import type { OnlineOrderStatus } from "@/types/enums";
import type { OnlineOrderDTO } from "@/types/o2o";

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

const DELIVERY_STEPS: Array<{ key: OnlineOrderStatus; label: string }> = [
  { key: "NEW", label: "Pesanan Masuk" },
  { key: "CONFIRMED", label: "Dikonfirmasi" },
  { key: "PREPARING", label: "Disiapkan" },
  { key: "OUT_FOR_DELIVERY", label: "Diantar Kurir" },
  { key: "COMPLETED", label: "Selesai" },
];

const PICKUP_STEPS: Array<{ key: OnlineOrderStatus; label: string }> = [
  { key: "NEW", label: "Pesanan Masuk" },
  { key: "CONFIRMED", label: "Dikonfirmasi" },
  { key: "PREPARING", label: "Disiapkan" },
  { key: "READY_FOR_PICKUP", label: "Siap Diambil" },
  { key: "COMPLETED", label: "Selesai" },
];

function TrackOrderContent() {
  const params = useParams<{ orderNumber: string }>();
  const searchParams = useSearchParams();
  const orderNumber = String(params?.orderNumber ?? "");
  const token = searchParams.get("t");

  const [order, setOrder] = useState<OnlineOrderDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!orderNumber) return;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);
      try {
        const query = token ? `?t=${encodeURIComponent(token)}` : "";
        const res = await fetch(
          `/api/public/orders/${encodeURIComponent(orderNumber)}${query}`,
        );
        const json = await res.json();
        if (!res.ok || !json.success) {
          setOrder(null);
          setErrorMsg(json.message ?? "Pesanan tidak ditemukan.");
          return;
        }
        setOrder(json.data as OnlineOrderDTO);
      } catch {
        setErrorMsg("Tidak dapat terhubung ke server.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderNumber, token],
  );

  useEffect(() => {
    loadOrder(false);
  }, [loadOrder]);

  if (loading) {
    return (
      <div className="min-h-screen bg-grosir-canvas px-4 py-10">
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="skeleton-bar h-32 rounded-2xl" />
          <div className="skeleton-bar h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (errorMsg || !order) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-grosir-canvas px-4 py-12 text-ink">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-7 text-center shadow-sm">
          <AlertCircle
            className="mx-auto h-10 w-10 text-copper"
            aria-hidden="true"
          />
          <h1 className="font-display mt-3 text-lg font-extrabold text-ink">
            Pesanan Tidak Ditemukan
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            {errorMsg ?? "Periksa kembali kode pesanan Anda."}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-pine px-5 text-xs font-extrabold text-white hover:bg-pine-deep"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  const steps =
    order.fulfillmentType === "DELIVERY" ? DELIVERY_STEPS : PICKUP_STEPS;
  const activeStepIdx = steps.findIndex((s) => s.key === order.status);
  const storeWa = normalizeWhatsappNumber(order.storeWhatsapp);

  const waText = [
    `Halo *${order.tenantName}* (${order.storeName}),`,
    `Saya baru memesan dengan kode *${order.orderNumber}*.`,
    `Nama: ${order.customerName}`,
    `Layanan: ${order.fulfillmentType === "DELIVERY" ? "Antar Kurir" : "Ambil di Toko"}`,
    `Total: *${formatRupiah(order.grandTotal)}* (${order.paymentMethod})`,
    typeof window !== "undefined" ? `Link lacak: ${window.location.href}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="min-h-screen bg-grosir-canvas text-ink">
      <header className="border-b border-pine-deep bg-pine text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3">
          <Link
            href={`/shop/${order.tenantSlug}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl pr-2 text-xs font-bold text-[#d8ede4] transition hover:text-white focus-visible:outline-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke {order.tenantName}</span>
          </Link>

          <div className="flex items-center gap-2">
            <AmbientMotionToggle variant="dark" compact />
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadOrder(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Segarkan</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-8">
        {/* Kartu Status Utama Deep Pine */}
        <section className="rounded-2xl bg-pine p-5 text-white shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-mono text-xs font-bold text-[#f3b699]">
                KODE PESANAN · [{order.storeCode}] {order.storeName}
              </div>
              <h1 className="font-display mt-1 font-mono text-xl font-extrabold text-white sm:text-2xl">
                {order.orderNumber}
              </h1>
              <p className="mt-1 text-xs text-[#d8ede4]">
                Dibuat pada {order.createdAtJakarta}
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                order.status === "CANCELLED"
                  ? "bg-red-600 text-white"
                  : order.status === "COMPLETED"
                    ? "bg-white text-pine"
                    : "bg-copper text-white"
              }`}
            >
              {order.status === "CANCELLED" ? (
                <XCircle className="h-4 w-4" aria-hidden="true" />
              ) : order.status === "COMPLETED" ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : order.fulfillmentType === "DELIVERY" ? (
                <Truck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{getOnlineOrderStatusLabel(order.status)}</span>
            </span>
          </div>

          {/* Stepper Progres */}
          {order.status === "CANCELLED" ? (
            <div className="mt-4 rounded-xl border border-red-300/50 bg-red-950/60 p-3.5 text-xs text-red-100">
              <strong>Pesanan dibatalkan:</strong>{" "}
              {order.cancelReason || "Dibatalkan oleh toko."}
            </div>
          ) : (
            <ol className="mt-5 grid grid-cols-5 gap-1.5 border-t border-dashed border-white/20 pt-4">
              {steps.map((step, idx) => {
                const done = activeStepIdx >= idx;
                return (
                  <li key={step.key} className="text-center">
                    <div
                      className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${
                        done
                          ? "bg-copper text-white"
                          : "border border-white/25 bg-pine-deep text-[#a9d5c4]"
                      }`}
                    >
                      {done ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        idx + 1
                      )}
                    </div>
                    <div
                      className={`mt-1.5 text-[10px] leading-tight font-bold sm:text-[11px] ${
                        done ? "text-white" : "text-[#a9d5c4]"
                      }`}
                    >
                      {step.label}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Tombol Kirim WA ke Toko */}
        {storeWa && order.status !== "CANCELLED" && (
          <section className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-canvas-border bg-white p-4 sm:flex-row sm:items-center">
            <div className="text-xs">
              <div className="font-extrabold text-ink">
                Konfirmasi atau kirim bukti bayar lewat WhatsApp?
              </div>
              <p className="mt-0.5 text-ink-muted">
                Ringkasan kode pesanan dan total belanja sudah terisi otomatis.
              </p>
            </div>
            <a
              href={`https://wa.me/${storeWa}?text=${encodeURIComponent(waText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>Hubungi Toko via WA</span>
            </a>
          </section>
        )}

        {/* Instruksi Pembayaran Non-Tunai jika Belum Lunas */}
        {order.paymentMethod !== "CASH" &&
          order.paymentStatus === "UNPAID" &&
          order.storePaymentNotes &&
          order.status !== "CANCELLED" && (
            <section className="rounded-2xl border border-[#e6cbbd] bg-copper-tint p-4 text-xs text-copper-ink">
              <div className="font-extrabold">
                Instruksi Pembayaran ({order.paymentMethod}):
              </div>
              <p className="mt-1 whitespace-pre-line font-semibold">
                {order.storePaymentNotes}
              </p>
            </section>
          )}

        {/* Detail Pengiriman & Rincian Nota */}
        <section className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs">
          <div className="ledger-divider grid gap-3 bg-[#faf7f2] p-5 text-xs sm:grid-cols-2">
            <div>
              <div className="font-bold text-ink-muted">Pemesan</div>
              <div className="mt-0.5 font-extrabold text-ink">
                {order.customerName}
              </div>
              <div className="font-mono text-ink-muted">
                {order.customerPhone}
              </div>
            </div>
            <div>
              <div className="font-bold text-ink-muted">
                {order.fulfillmentType === "DELIVERY"
                  ? "Alamat Pengiriman"
                  : "Lokasi Pengambilan (Pickup)"}
              </div>
              <div className="mt-0.5 font-semibold text-ink">
                {order.fulfillmentType === "DELIVERY"
                  ? order.deliveryAddress || "-"
                  : order.storeAddress || `${order.tenantName} (${order.storeName})`}
              </div>
              {order.deliveryNotes && (
                <div className="mt-1 text-[11px] text-ink-muted">
                  Catatan: {order.deliveryNotes}
                </div>
              )}
            </div>
          </div>

          <div className="divide-y divide-dashed divide-[#dcd4c3] px-5">
            {order.items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 py-3.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-extrabold text-ink">
                    {item.productName}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                    <span>
                      {Number(item.qty)} {item.unitName} ×{" "}
                      <strong className="text-pine">
                        {formatRupiah(item.unitPrice)}
                      </strong>
                    </span>
                    {item.appliedTierLabel && (
                      <span className="rounded bg-copper-tint px-1.5 py-0.5 font-extrabold text-copper-ink">
                        {item.appliedTierLabel}
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 font-extrabold tabular-nums text-ink">
                  {formatRupiah(item.lineTotal)}
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-canvas-border bg-[#faf7f2] p-5 text-xs">
            <div className="space-y-1.5">
              <div className="flex justify-between text-ink-muted">
                <span>Subtotal</span>
                <strong className="tabular-nums text-ink">
                  {formatRupiah(order.subtotal)}
                </strong>
              </div>
              {Number(order.wholesaleSavings) > 0 && (
                <div className="flex justify-between text-copper-ink">
                  <span>Hemat Harga Grosir</span>
                  <strong className="tabular-nums">
                    -{formatRupiah(order.wholesaleSavings)}
                  </strong>
                </div>
              )}
              <div className="flex justify-between text-ink-muted">
                <span>Ongkos Kirim</span>
                <strong className="tabular-nums text-ink">
                  {Number(order.deliveryFee) === 0
                    ? "Gratis"
                    : formatRupiah(order.deliveryFee)}
                </strong>
              </div>
              <div className="flex items-baseline justify-between border-t border-dashed border-[#cfc5b0] pt-2.5">
                <span className="font-bold text-ink">
                  Total ({order.paymentMethod} ·{" "}
                  {order.paymentStatus === "PAID" ? "Lunas" : "Belum Lunas"})
                </span>
                <span className="font-display text-xl font-extrabold tabular-nums text-pine">
                  {formatRupiah(order.grandTotal)}
                </span>
              </div>
              {order.linkedReceiptNumber && (
                <div className="pt-1 font-mono text-[11px] font-bold text-pine">
                  Nomor Struk Resmi: {order.linkedReceiptNumber}
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="flex justify-center pt-2">
          <Link
            href={`/shop/${order.tenantSlug}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-canvas-border bg-white px-5 text-xs font-extrabold text-ink transition hover:border-pine hover:bg-surface-muted"
          >
            <Store className="h-4 w-4 text-copper" aria-hidden="true" />
            <span>Belanja Lagi di {order.tenantName}</span>
          </Link>
        </div>
      </main>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-grosir-canvas p-6">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-ink-muted">
            <Package className="h-5 w-5 text-pine" aria-hidden="true" />
            <span>Memuat status pesanan...</span>
          </div>
        </div>
      }
    >
      <TrackOrderContent />
    </Suspense>
  );
}
