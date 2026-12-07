"use client";

import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Info,
  MapPin,
  MessageCircle,
  Package,
  RefreshCw,
  ShoppingBag,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";
import { DigitalPaymentPanel } from "@/components/shop/DigitalPaymentPanel";
import { OrderChatBox } from "@/components/shop/OrderChatBox";
import { OrderReviewCard } from "@/components/shop/OrderReviewCard";
import {
  getOnlineOrderStatusLabel,
  getPaymentMethodLabel,
  normalizeWhatsappNumber,
} from "@/features/o2o/calculations";
import {
  buildGoogleMapsUrl,
  formatDistanceKm,
  isValidGeoPoint,
  parseCoordinateValue,
} from "@/features/o2o/geo";
import {
  getBrowserNotificationPermission,
  requestOrderNotificationPermission,
  showPwaOrderNotification,
  type NotificationPermissionState,
} from "@/features/o2o/pwa-notifications";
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
  const [copiedKind, setCopiedKind] = useState<"code" | "link" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] =
    useState<NotificationPermissionState>("default");
  const lastStatusRef = useRef<OnlineOrderStatus | null>(null);

  useEffect(() => {
    setNotifPerm(getBrowserNotificationPermission());
  }, []);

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
        const nextOrder = json.data as OnlineOrderDTO;
        if (
          lastStatusRef.current &&
          lastStatusRef.current !== nextOrder.status
        ) {
          void showPwaOrderNotification({
            title: `Update Pesanan ${nextOrder.orderNumber}`,
            body: `Status terbaru: ${getOnlineOrderStatusLabel(nextOrder.status)} (${nextOrder.tenantName})`,
            tag: `order-${nextOrder.orderNumber}`,
            url: `/track/${nextOrder.orderNumber}${token ? `?t=${token}` : ""}`,
          });
        }
        lastStatusRef.current = nextOrder.status;
        setOrder(nextOrder);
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

  // Auto-refresh status pesanan aktif setiap 25 detik saat tab terlihat
  const orderStatus = order?.status;
  useEffect(() => {
    if (
      !orderStatus ||
      orderStatus === "COMPLETED" ||
      orderStatus === "CANCELLED"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadOrder(true);
      }
    }, 25_000);
    return () => window.clearInterval(timer);
  }, [orderStatus, loadOrder]);

  async function handleCopy(kind: "code" | "link") {
    if (!order || typeof window === "undefined") return;
    const text = kind === "code" ? order.orderNumber : window.location.href;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => {
        setCopiedKind((prev) => (prev === kind ? null : prev));
      }, 2000);
    } catch {
      // Abaikan jika clipboard ditolak browser
    }
  }

  async function handleConsumerCancel() {
    if (!order || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const res = await fetch(
        `/api/consumer/orders/${encodeURIComponent(order.id)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Dibatalkan oleh pembeli" }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setCancelError(json.message ?? "Gagal membatalkan pesanan.");
        return;
      }
      setConfirmCancel(false);
      await loadOrder(true);
    } catch {
      setCancelError("Gagal terhubung ke server.");
    } finally {
      setCancelling(false);
    }
  }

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
            href="/shop"
            className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-pine px-5 text-xs font-extrabold text-white hover:bg-pine-deep"
          >
            Kembali ke Daftar Toko
          </Link>
        </div>
      </div>
    );
  }

  const steps =
    order.fulfillmentType === "DELIVERY" ? DELIVERY_STEPS : PICKUP_STEPS;
  const activeStepIdx = steps.findIndex((s) => s.key === order.status);
  const storeWa = normalizeWhatsappNumber(order.storeWhatsapp);

  const waGreeting =
    order.status === "NEW" || order.status === "CONFIRMED"
      ? `Saya baru memesan dengan kode *${order.orderNumber}*.`
      : `Saya ingin menanyakan pesanan *${order.orderNumber}* (${getOnlineOrderStatusLabel(order.status)}).`;
  const waItemLines = order.items
    .slice(0, 8)
    .map((it) => `- ${Number(it.qty)} ${it.unitName} ${it.productName}`);
  if (order.items.length > 8) {
    waItemLines.push(`- ...dan ${order.items.length - 8} item lainnya`);
  }
  const cleanTrackUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/track/${encodeURIComponent(order.orderNumber)}`
      : "";
  const deliveryLine =
    order.fulfillmentType === "DELIVERY" &&
    order.deliveryAddress &&
    !order.deliveryAddress.startsWith("Alamat disembunyikan")
      ? `Alamat: ${order.deliveryAddress}`
      : "";

  const paymentLabel = getPaymentMethodLabel(
    order.paymentMethod,
    order.fulfillmentType,
  );
  const isSensitiveMasked =
    order.customerPhone.startsWith("*****") ||
    Boolean(order.deliveryAddress?.startsWith("Alamat disembunyikan"));
  const shopHref = `/shop/${encodeURIComponent(order.tenantSlug)}?storeId=${encodeURIComponent(order.storeId)}`;

  const waText = [
    `Halo *${order.tenantName}* (${order.storeName}),`,
    waGreeting,
    `Pemesan: ${order.customerName}`,
    `Layanan: ${order.fulfillmentType === "DELIVERY" ? "Antar Kurir" : "Ambil di Toko"}`,
    deliveryLine,
    "Rincian barang:",
    ...waItemLines,
    `Total: *${formatRupiah(order.grandTotal)}* (${paymentLabel})`,
    cleanTrackUrl ? `Link status: ${cleanTrackUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="min-h-screen overflow-x-clip bg-grosir-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Lompat ke detail pesanan
      </a>
      <header className="border-b border-pine-deep bg-pine text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3">
          <Link
            href={shopHref}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl pr-2 text-xs font-bold text-[#d8ede4] transition hover:text-white focus-visible:outline-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="truncate">Kembali ke {order.tenantName}</span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/shop/orders"
              className="hidden min-h-11 items-center rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white sm:inline-flex"
            >
              Pesanan Saya
            </Link>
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

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-8"
      >
        {/* Kartu Status Utama Deep Pine */}
        <section className="rounded-2xl bg-pine p-5 text-white shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-mono text-xs font-bold text-[#f3b699]">
                KODE PESANAN · [{order.storeCode}] {order.storeName}
              </div>
              <h1 className="mt-1 font-mono text-xl font-extrabold text-white sm:text-2xl">
                {order.orderNumber}
              </h1>
              <p className="mt-1 text-xs text-[#d8ede4]">
                Dibuat pada {order.createdAtJakarta}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy("code")}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {copiedKind === "code" ? "Kode Disalin!" : "Salin Kode"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy("link")}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {copiedKind === "link" ? "Link Disalin!" : "Salin Link"}
                  </span>
                </button>
                {notifPerm !== "unsupported" &&
                  order.status !== "COMPLETED" &&
                  order.status !== "CANCELLED" && (
                    <button
                      type="button"
                      onClick={async () => {
                        const perm = await requestOrderNotificationPermission({
                          orderNumber: order.orderNumber,
                        });
                        setNotifPerm(perm);
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                    >
                      {notifPerm === "granted" ? (
                        <BellRing className="h-3.5 w-3.5 text-[#f7d277]" aria-hidden="true" />
                      ) : (
                        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {notifPerm === "granted"
                          ? "Notifikasi Aktif"
                          : notifPerm === "denied"
                            ? "Notifikasi Diblokir"
                            : "Aktifkan Notifikasi"}
                      </span>
                    </button>
                  )}
              </div>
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
                const isCurrent = activeStepIdx === idx;
                return (
                  <li
                    key={step.key}
                    aria-current={isCurrent ? "step" : undefined}
                    className="text-center"
                  >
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

        {isSensitiveMasked && (
          <section className="flex flex-col justify-between gap-2 rounded-2xl border border-canvas-border bg-[#faf7f2] p-4 text-xs text-ink-muted sm:flex-row sm:items-center">
            <div className="flex items-start gap-2">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-pine"
                aria-hidden="true"
              />
              <span>
                Sebagian data pribadi disamarkan untuk menjaga privasi. Buka
                tautan asli setelah checkout atau masuk ke akun pembeli Anda.
              </span>
            </div>
            <Link
              href={`/shop/login?redirect=${encodeURIComponent(`/track/${order.orderNumber}`)}`}
              className="inline-flex min-h-11 shrink-0 items-center font-extrabold text-copper-ink underline"
            >
              Masuk Akun
            </Link>
          </section>
        )}

        {!isSensitiveMasked && (
          <OrderChatBox
            orderNumber={order.orderNumber}
            token={token}
            storeName={`${order.tenantName} (${order.storeName})`}
            orderStatus={order.status}
          />
        )}

        {/* Pembatalan Mandiri oleh Pemilik Akun (hanya status NEW) */}
        {order.canConsumerCancel && order.status === "NEW" && (
          <section className="space-y-2 rounded-2xl border border-red-200 bg-white p-4 text-xs">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="font-extrabold text-ink">
                  Salah pesan atau ingin membatalkan?
                </div>
                <p className="mt-0.5 text-ink-muted">
                  Pesanan masih berstatus baru dan belum dikonfirmasi toko.
                </p>
              </div>
              {confirmCancel ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleConsumerCancel}
                    className="inline-flex min-h-11 items-center rounded-xl bg-red-600 px-4 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {cancelling ? "Membatalkan..." : "Yakin Batalkan?"}
                  </button>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => setConfirmCancel(false)}
                    className="inline-flex min-h-11 items-center rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink hover:bg-surface-muted"
                  >
                    Tidak
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-extrabold text-red-700 hover:bg-red-100"
                >
                  Batalkan Pesanan
                </button>
              )}
            </div>
            {cancelError && (
              <p role="alert" className="font-bold text-red-700">
                {cancelError}
              </p>
            )}
          </section>
        )}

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
          order.status !== "CANCELLED" && (
            <section className="rounded-2xl border border-[#e6cbbd] bg-copper-tint p-4 text-xs text-copper-ink">
              <div className="font-extrabold">
                Instruksi Pembayaran ({paymentLabel}):
              </div>
              <p className="mt-1 whitespace-pre-line font-semibold">
                {order.storePaymentNotes ||
                  "Silakan hubungi toko lewat tombol WhatsApp di atas untuk meminta nomor rekening atau kode QRIS pembayaran."}
              </p>
            </section>
          )}

        {/* Detail Pengiriman & Rincian Nota */}
        {order.activePayment && (
          <DigitalPaymentPanel
            orderNumber={order.orderNumber}
            token={token}
            payment={order.activePayment}
            onPaymentUpdated={() => void loadOrder(true)}
          />
        )}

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
              {order.deliverySlotLabel && (
                <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-pine-tint px-2 py-0.5 text-[11px] font-bold text-pine">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>Slot: {order.deliverySlotLabel}</span>
                </div>
              )}
              {(() => {
                const lat = parseCoordinateValue(order.deliveryLatitude);
                const lng = parseCoordinateValue(order.deliveryLongitude);
                const hasPin = isValidGeoPoint(lat, lng);
                const hasDist = Boolean(order.deliveryDistanceKm);
                if (!hasPin && !hasDist) return null;
                return (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {hasDist && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        Jarak {formatDistanceKm(order.deliveryDistanceKm)}
                      </span>
                    )}
                    {hasPin && lat !== null && lng !== null && (
                      <a
                        href={buildGoogleMapsUrl(lat, lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-pine/30 bg-white px-2 py-0.5 text-[11px] font-extrabold text-pine transition hover:bg-pine-tint"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        <span>Lihat Titik di Peta</span>
                      </a>
                    )}
                  </div>
                );
              })()}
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
              {Number(order.voucherDiscount ?? 0) > 0 && (
                <div className="flex justify-between text-emerald-800">
                  <span>Voucher ({order.voucherCode ?? "Promo"})</span>
                  <strong className="tabular-nums">
                    -{formatRupiah(order.voucherDiscount ?? "0")}
                  </strong>
                </div>
              )}
              {Number(order.loyaltyDiscount ?? 0) > 0 && (
                <div className="flex justify-between text-emerald-800">
                  <span>Tukar {order.loyaltyPointsRedeemed ?? 0} Poin</span>
                  <strong className="tabular-nums">
                    -{formatRupiah(order.loyaltyDiscount ?? "0")}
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
                  Total ({paymentLabel} ·{" "}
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

        {/* Foto Bukti Serah Terima Kurir */}
        {order.deliveryProofUrl && (
          <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-ink">
                <Camera className="h-4 w-4 text-pine" aria-hidden="true" />
                <span>Foto Bukti Serah Terima</span>
              </div>
              {order.deliveryProofAtJakarta && (
                <span className="font-mono text-[10px] text-ink-muted">
                  {order.deliveryProofAtJakarta}
                </span>
              )}
            </div>
            <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <Image
                src={order.deliveryProofUrl}
                alt={`Bukti serah terima pesanan ${order.orderNumber}`}
                width={720}
                height={480}
                unoptimized
                className="max-h-80 w-full object-contain"
              />
            </div>
          </section>
        )}

        {/* Rating & Ulasan Setelah Pesanan Selesai */}
        {order.status === "COMPLETED" && (
          <OrderReviewCard
            orderNumber={order.orderNumber}
            token={token}
            existingReview={order.review ?? null}
            onReviewSubmitted={(review) =>
              setOrder((prev) => (prev ? { ...prev, review } : prev))
            }
          />
        )}

        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <Link
            href={shopHref}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-canvas-border bg-white px-5 text-xs font-extrabold text-ink transition hover:border-pine hover:bg-surface-muted"
          >
            <Store className="h-4 w-4 text-copper" aria-hidden="true" />
            <span>Belanja Lagi di {order.tenantName}</span>
          </Link>
          <Link
            href="/shop/orders"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-canvas-border bg-white px-5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
          >
            <span>Semua Pesanan Saya</span>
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
