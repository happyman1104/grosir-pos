"use client";

import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import {
  getOnlineOrderStatusLabel,
  normalizeWhatsappNumber,
} from "@/features/o2o/calculations";
import {
  buildGoogleMapsUrl,
  formatDistanceKm,
  isValidGeoPoint,
  parseCoordinateValue,
} from "@/features/o2o/geo";
import type { VerifiedAuthContext } from "@/types/auth";
import type { OnlineOrderStatus, PaymentMethod } from "@/types/enums";
import type { OnlineOrderDTO, OnlineOrderListStatsDTO } from "@/types/o2o";

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

type StatusTab = OnlineOrderStatus | "ALL";

export default function OrdersPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [orders, setOrders] = useState<OnlineOrderDTO[]>([]);
  const [stats, setStats] = useState<OnlineOrderListStatsDTO>({
    newCount: 0,
    inProgressCount: 0,
    readyOrDeliveryCount: 0,
    completedCount: 0,
    cancelledCount: 0,
  });
  const [statusFilter, setStatusFilter] = useState<StatusTab>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [copiedShopLink, setCopiedShopLink] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const ordersAbortRef = useRef<AbortController | null>(null);
  const hasLoadedOrdersRef = useRef(false);

  // Modal Selesaikan Pesanan (konversi ke Sale)
  const [completingOrder, setCompletingOrder] = useState<OnlineOrderDTO | null>(
    null,
  );
  const [completePaymentMethod, setCompletePaymentMethod] =
    useState<PaymentMethod>("CASH");
  const [completePaymentRef, setCompletePaymentRef] = useState("");
  const [completeNotes, setCompleteNotes] = useState("");
  const [submittingComplete, setSubmittingComplete] = useState(false);

  // Modal Batalkan Pesanan
  const [cancellingOrder, setCancellingOrder] = useState<OnlineOrderDTO | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState("");
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Modal Cetak Slip 80mm
  const [printingOrder, setPrintingOrder] = useState<OnlineOrderDTO | null>(
    null,
  );
  const [uploadingProofOrderId, setUploadingProofOrderId] = useState<
    string | null
  >(null);

  async function handleUploadDeliveryProof(orderId: string, file: File) {
    setUploadingProofOrderId(orderId);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/orders/${orderId}/delivery-proof`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setFeedback({
          type: "error",
          text: json?.message ?? "Gagal mengunggah foto bukti antar.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: json.message ?? "Foto bukti serah terima berhasil disimpan.",
      });
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, deliveryProofUrl: json.data?.deliveryProofUrl ?? o.deliveryProofUrl }
            : o,
        ),
      );
    } catch {
      setFeedback({
        type: "error",
        text: "Gagal terhubung ke server saat mengunggah foto.",
      });
    } finally {
      setUploadingProofOrderId(null);
    }
  }

  const loadAuth = useCallback(async () => {
    setLoadingAuth(true);
    setAuthError(null);
    try {
      const meRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login");
        return;
      }
      const meJson = await meRes.json().catch(() => null);
      if (!meRes.ok || !meJson?.success) {
        setAuthError(
          meJson?.message ??
            `Gagal memuat sesi pengguna (HTTP ${meRes.status}). Silakan coba muat ulang.`,
        );
        return;
      }
      setAuth(meJson.data as VerifiedAuthContext);
    } catch {
      setAuthError(
        "Gagal terhubung ke server. Periksa koneksi internet lalu coba muat ulang.",
      );
    } finally {
      setLoadingAuth(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAuth();
  }, [loadAuth]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadOrders = useCallback(
    async (opts?: {
      status?: StatusTab;
      keyword?: string;
      silent?: boolean;
    }) => {
      const targetStatus = opts?.status ?? statusFilter;
      const targetSearch = opts?.keyword ?? debouncedSearch;

      ordersAbortRef.current?.abort();
      const controller = new AbortController();
      ordersAbortRef.current = controller;

      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoadingOrders(true);
      }
      setOrdersError(null);
      try {
        const params = new URLSearchParams();
        if (targetStatus !== "ALL") params.set("status", targetStatus);
        if (targetSearch.trim()) params.set("search", targetSearch.trim());

        const ordersRes = await fetch(`/api/orders?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (ordersRes.status === 401 || ordersRes.status === 403) {
          router.push("/login");
          return;
        }

        const ordersJson = await ordersRes.json().catch(() => null);
        if (!ordersRes.ok || !ordersJson?.success) {
          setOrdersError(
            ordersJson?.message ??
              `Gagal memuat daftar pesanan online (HTTP ${ordersRes.status}).`,
          );
          return;
        }

        setOrders(ordersJson.data.orders ?? []);
        setStats(ordersJson.data.stats);
        hasLoadedOrdersRef.current = true;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setOrdersError(
          "Gagal terhubung ke server saat memuat pesanan online. Periksa koneksi lalu coba lagi.",
        );
      } finally {
        if (ordersAbortRef.current === controller) {
          setLoadingOrders(false);
          setRefreshing(false);
        }
      }
    },
    [router, statusFilter, debouncedSearch],
  );

  useEffect(() => {
    if (!auth) return;
    void loadOrders({ silent: hasLoadedOrdersRef.current });
  }, [auth, loadOrders]);

  useEffect(() => {
    return () => {
      ordersAbortRef.current?.abort();
    };
  }, []);

  // Tutup modal dengan Escape
  useEffect(() => {
    if (!completingOrder && !cancellingOrder && !printingOrder) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCompletingOrder(null);
        setCancellingOrder(null);
        setPrintingOrder(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [completingOrder, cancellingOrder, printingOrder]);

  async function handleCopyShopLink() {
    if (!auth || typeof window === "undefined") return;
    const url = `${window.location.origin}/shop/${auth.tenant.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShopLink(true);
      setTimeout(() => setCopiedShopLink(false), 2500);
    } catch {
      setFeedback({ type: "success", text: `Link etalase: ${url}` });
    }
  }

  async function handleStatusTransition(
    order: OnlineOrderDTO,
    nextStatus:
      | "CONFIRMED"
      | "PREPARING"
      | "OUT_FOR_DELIVERY"
      | "READY_FOR_PICKUP",
  ) {
    setBusyOrderId(order.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message ?? "Gagal memperbarui status pesanan.",
        });
        return;
      }
      setFeedback({ type: "success", text: json.message });
      await loadOrders({ silent: true });
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setBusyOrderId(null);
    }
  }

  function openCompleteModal(order: OnlineOrderDTO) {
    setCompletingOrder(order);
    setCompletePaymentMethod(order.paymentMethod);
    setCompletePaymentRef(order.paymentReference ?? "");
    setCompleteNotes("");
  }

  async function handleConfirmComplete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!completingOrder) return;
    setSubmittingComplete(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/orders/${completingOrder.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethod: completePaymentMethod,
          paymentReference: completePaymentRef.trim() || undefined,
          notes: completeNotes.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message ?? "Gagal menyelesaikan pesanan.",
        });
        return;
      }
      const completedOrder = json.data as OnlineOrderDTO;
      setCompletingOrder(null);
      setFeedback({ type: "success", text: json.message });
      setPrintingOrder(completedOrder);
      await loadOrders({ silent: true });
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setSubmittingComplete(false);
    }
  }

  async function handleConfirmCancel(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cancellingOrder) return;
    setSubmittingCancel(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/orders/${cancellingOrder.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message ?? "Gagal membatalkan pesanan.",
        });
        return;
      }
      setCancellingOrder(null);
      setCancelReason("");
      setFeedback({ type: "success", text: json.message });
      await loadOrders({ silent: true });
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setSubmittingCancel(false);
    }
  }

  if (loadingAuth && !auth) {
    return <PageSkeleton label="Memuat daftar pesanan online cabang..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-ink">
                Gagal Memuat Pesanan Online
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {authError ??
                  "Sesi pengguna tidak dapat dimuat. Silakan coba muat ulang."}
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void loadAuth()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-deep"
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Coba Muat Ulang
            </button>
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink transition hover:bg-surface-muted"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const canCompleteOrCancel =
    auth.role === "OWNER" || auth.role === "ADMIN" || auth.role === "CASHIER";

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-5 px-3 py-4 sm:px-4 sm:py-6 print:hidden"
      >
        {/* Header Kompak */}
        <section className="ledger-divider flex flex-col justify-between gap-3 pb-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Pesanan Online
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Kelola pesanan masuk dari etalase hingga selesai.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyShopLink}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
            >
              <Copy className="h-3.5 w-3.5 text-copper" aria-hidden="true" />
              <span>
                {copiedShopLink ? "Link Tersalin!" : "Salin Link Etalase"}
              </span>
            </button>
            <Link
              href={`/shop/${auth.tenant.slug}`}
              target="_blank"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Buka Etalase</span>
            </Link>
          </div>
        </section>

        {/* Panel Fokus Deep Pine Ringkasan Status */}
        <section className="rounded-2xl bg-pine p-5 text-white shadow-sm">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/15 bg-pine-deep/75 p-3.5">
              <div className="text-[11px] font-bold text-[#f3b699]">
                Perlu Konfirmasi
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold tabular-nums text-white">
                {stats.newCount}
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-pine-deep/75 p-3.5">
              <div className="text-[11px] font-bold text-[#d8ede4]">
                Sedang Diproses
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold tabular-nums text-white">
                {stats.inProgressCount}
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-pine-deep/75 p-3.5">
              <div className="text-[11px] font-bold text-[#d8ede4]">
                Diantar / Siap Ambil
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold tabular-nums text-white">
                {stats.readyOrDeliveryCount}
              </div>
            </div>
            <div className="rounded-xl border border-white/15 bg-pine-deep/75 p-3.5">
              <div className="text-[11px] font-bold text-[#a9d5c4]">
                Selesai ({stats.cancelledCount} batal)
              </div>
              <div className="font-display mt-1 text-2xl font-extrabold tabular-nums text-white">
                {stats.completedCount}
              </div>
            </div>
          </div>
        </section>

        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-pine-tint text-pine"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setFeedback(null)}
              className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Filter Status & Pencarian */}
        <section className="space-y-3 rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadOrders({ keyword: search, silent: true });
              }}
              className="relative flex-1"
            >
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor pesanan, nama pemesan, atau nomor WA..."
                className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] pr-4 pl-10 text-sm text-ink focus:border-pine focus:bg-white"
              />
            </form>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadOrders({ silent: true })}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { key: "ALL", label: "Semua" },
                { key: "NEW", label: `Baru (${stats.newCount})` },
                { key: "CONFIRMED", label: "Dikonfirmasi" },
                { key: "PREPARING", label: "Disiapkan" },
                { key: "OUT_FOR_DELIVERY", label: "Diantar Kurir" },
                { key: "READY_FOR_PICKUP", label: "Siap Diambil" },
                { key: "COMPLETED", label: "Selesai" },
                { key: "CANCELLED", label: "Dibatalkan" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-10 shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                  statusFilter === tab.key
                    ? "bg-pine text-white"
                    : "border border-canvas-border bg-[#faf7f2] text-ink hover:border-pine"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {ordersError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{ordersError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadOrders({ silent: true })}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-extrabold text-red-800 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Coba Lagi
            </button>
          </div>
        )}

        {/* Daftar Pesanan */}
        {loadingOrders && orders.length === 0 ? (
          <section className="rounded-2xl border border-canvas-border bg-white p-10 text-center text-sm text-ink-muted">
            Memuat daftar pesanan online...
          </section>
        ) : ordersError && orders.length === 0 ? null : orders.length === 0 ? (
          <section className="rounded-2xl border border-canvas-border bg-white p-10 text-center">
            <ShoppingBag
              className="mx-auto h-10 w-10 text-ink-muted"
              aria-hidden="true"
            />
            <h2 className="font-display mt-3 text-base font-extrabold text-ink">
              Belum ada pesanan online
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Aktifkan etalase cabang di{" "}
              <Link
                href="/settings?tab=stores"
                className="font-bold text-copper-ink underline"
              >
                Pengaturan Cabang
              </Link>{" "}
              lalu bagikan tautan etalase ke pelanggan Anda.
            </p>
          </section>
        ) : (
          <section className="space-y-4">
            {orders.map((order) => {
              const isBusy = busyOrderId === order.id;
              const custWa = normalizeWhatsappNumber(order.customerPhone);
              const trackUrl =
                typeof window !== "undefined" && order.publicToken
                  ? `${window.location.origin}/track/${order.orderNumber}?t=${order.publicToken}`
                  : "";
              const waCustomerMsg = [
                `Halo Kak ${order.customerName}, ini dari *${order.tenantName}* (${order.storeName}).`,
                `Status pesanan *${order.orderNumber}*: *${getOnlineOrderStatusLabel(order.status)}*.`,
                `Total: ${formatRupiah(order.grandTotal)} (${order.paymentMethod}).`,
                trackUrl ? `Pantau pesanan di sini: ${trackUrl}` : "",
              ]
                .filter(Boolean)
                .join("\n");

              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs"
                >
                  {/* Header Kartu Pesanan */}
                  <div className="ledger-divider flex flex-wrap items-start justify-between gap-3 bg-[#faf7f2] px-4 py-3.5 sm:px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-ink">
                          {order.orderNumber}
                        </span>
                        <span
                          className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${
                            order.status === "NEW"
                              ? "bg-copper text-white"
                              : order.status === "COMPLETED"
                                ? "bg-pine text-white"
                                : order.status === "CANCELLED"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-pine-tint text-pine"
                          }`}
                        >
                          {getOnlineOrderStatusLabel(order.status)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-canvas-border bg-white px-2 py-0.5 text-[11px] font-bold text-ink">
                          {order.fulfillmentType === "DELIVERY" ? (
                            <>
                              <Truck
                                className="h-3 w-3 text-copper"
                                aria-hidden="true"
                              />
                              Antar Kurir
                            </>
                          ) : (
                            <>
                              <ShoppingBag
                                className="h-3 w-3 text-pine"
                                aria-hidden="true"
                              />
                              Ambil di Toko
                            </>
                          )}
                        </span>
                        {order.stockReserved && (
                          <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                            Stok Ditahan
                          </span>
                        )}
                        {order.deliverySlotLabel && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-pine-tint px-2 py-0.5 text-[11px] font-bold text-pine">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {order.deliverySlotLabel}
                          </span>
                        )}
                        {order.deliveryProofUrl && (
                          <a
                            href={order.deliveryProofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900 underline"
                          >
                            <Camera className="h-3 w-3" aria-hidden="true" />
                            Bukti Antar
                          </a>
                        )}
                        {order.review && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-hidden="true" />
                            {order.review.rating}/5
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-ink-muted">
                        {order.createdAtJakarta} · Pembayaran:{" "}
                        <strong className="text-ink">
                          {order.paymentMethod}
                        </strong>{" "}
                        ({order.paymentStatus === "PAID" ? "Lunas" : "Belum Lunas"})
                        {order.linkedReceiptNumber && (
                          <>
                            {" "}
                            · Struk:{" "}
                            <strong className="font-mono text-pine">
                              {order.linkedReceiptNumber}
                            </strong>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-display text-lg font-extrabold tabular-nums text-pine">
                        {formatRupiah(order.grandTotal)}
                      </div>
                      {Number(order.deliveryFee) > 0 && (
                        <div className="text-[11px] text-ink-muted">
                          Termasuk ongkir {formatRupiah(order.deliveryFee)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Isi Kartu: Info Pemesan & Daftar Barang */}
                  <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-12">
                    <div className="space-y-1.5 text-xs lg:col-span-5">
                      <div className="font-extrabold text-ink">
                        {order.customerName}
                      </div>
                      <div className="font-mono text-ink-muted">
                        WA: {order.customerPhone}
                      </div>
                      {order.deliveryAddress && (
                        <p className="leading-relaxed text-ink">
                          <strong>Alamat:</strong> {order.deliveryAddress}
                        </p>
                      )}
                      {(() => {
                        const lat = parseCoordinateValue(order.deliveryLatitude);
                        const lng = parseCoordinateValue(order.deliveryLongitude);
                        const hasPin = isValidGeoPoint(lat, lng);
                        const hasDist = Boolean(order.deliveryDistanceKm);
                        if (!hasPin && !hasDist) return null;
                        return (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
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
                                className="inline-flex items-center gap-1 rounded-md border border-pine/30 bg-pine-tint px-2 py-0.5 text-[11px] font-extrabold text-pine transition hover:bg-pine hover:text-white"
                              >
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                <span>Buka Peta / Rute Kurir</span>
                              </a>
                            )}
                          </div>
                        );
                      })()}
                      {order.deliveryNotes && (
                        <p className="rounded-lg bg-surface-muted px-2.5 py-1.5 text-[11px] text-ink">
                          <strong>Catatan:</strong> {order.deliveryNotes}
                        </p>
                      )}
                      {order.cancelReason && (
                        <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-800">
                          Alasan Batal: {order.cancelReason}
                        </p>
                      )}
                    </div>

                    <div className="divide-y divide-dashed divide-[#dcd4c3] rounded-xl border border-canvas-border bg-[#faf7f2]/70 px-3.5 py-1 lg:col-span-7">
                      {order.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start justify-between gap-2 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-ink">
                              {item.productName}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {Number(item.qty)} {item.unitName} ×{" "}
                              {formatRupiah(item.unitPrice)}
                              {item.appliedTierLabel
                                ? ` (${item.appliedTierLabel})`
                                : ""}
                            </div>
                          </div>
                          <div className="shrink-0 font-extrabold tabular-nums text-ink">
                            {formatRupiah(item.lineTotal)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bar Tombol Aksi */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-canvas-border bg-[#faf7f2]/60 px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center gap-2">
                      {custWa && (
                        <a
                          href={`https://wa.me/${custWa}?text=${encodeURIComponent(waCustomerMsg)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
                        >
                          <MessageCircle
                            className="h-3.5 w-3.5 text-pine"
                            aria-hidden="true"
                          />
                          <span>Chat WA Pembeli</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setPrintingOrder(order)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cetak Slip 80mm</span>
                      </button>
                      {order.status !== "CANCELLED" && (
                        <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted">
                          <Camera className="h-3.5 w-3.5 text-pine" aria-hidden="true" />
                          <span>
                            {uploadingProofOrderId === order.id
                              ? "Mengunggah..."
                              : order.deliveryProofUrl
                                ? "Ganti Bukti Antar"
                                : "Foto Bukti Antar"}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            capture="environment"
                            disabled={uploadingProofOrderId === order.id}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (f) {
                                void handleUploadDeliveryProof(order.id, f);
                              }
                            }}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {order.status === "NEW" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleStatusTransition(order, "CONFIRMED")
                          }
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover disabled:opacity-50"
                        >
                          <CheckCircle2
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                          <span>Terima &amp; Tahan Stok</span>
                        </button>
                      )}

                      {order.status === "CONFIRMED" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleStatusTransition(order, "PREPARING")
                          }
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-deep disabled:opacity-50"
                        >
                          <Package className="h-4 w-4" aria-hidden="true" />
                          <span>Mulai Siapkan Barang</span>
                        </button>
                      )}

                      {(order.status === "CONFIRMED" ||
                        order.status === "PREPARING") && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleStatusTransition(
                              order,
                              order.fulfillmentType === "DELIVERY"
                                ? "OUT_FOR_DELIVERY"
                                : "READY_FOR_PICKUP",
                            )
                          }
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover disabled:opacity-50"
                        >
                          {order.fulfillmentType === "DELIVERY" ? (
                            <>
                              <Truck className="h-4 w-4" aria-hidden="true" />
                              <span>Kirim via Kurir</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              <span>Tandai Siap Diambil</span>
                            </>
                          )}
                        </button>
                      )}

                      {(order.status === "OUT_FOR_DELIVERY" ||
                        order.status === "READY_FOR_PICKUP") &&
                        canCompleteOrCancel && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openCompleteModal(order)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-deep disabled:opacity-50"
                          >
                            <CheckCircle2
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            <span>Selesaikan &amp; Catat Penjualan</span>
                          </button>
                        )}

                      <Link
                        href={`/chat?orderId=${encodeURIComponent(order.id)}`}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-pine/30 bg-pine-tint px-3 text-xs font-extrabold text-pine transition hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Chat</span>
                      </Link>

                      {order.status !== "COMPLETED" &&
                        order.status !== "CANCELLED" &&
                        canCompleteOrCancel && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setCancellingOrder(order);
                              setCancelReason("");
                            }}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                          >
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                            <span>Batalkan</span>
                          </button>
                        )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* Modal Konfirmasi Selesai -> Konversi ke Sale */}
      {completingOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="complete-order-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161b18]/65 p-4"
        >
          <div className="ledger-enter w-full max-w-md overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-pine px-5 py-4 text-white">
              <h2
                id="complete-order-title"
                className="font-display text-base font-extrabold"
              >
                Selesaikan Pesanan {completingOrder.orderNumber}
              </h2>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setCompletingOrder(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleConfirmComplete} className="space-y-4 p-5">
              <div className="rounded-xl border border-canvas-border bg-[#faf7f2] p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Pemesan</span>
                  <strong className="text-ink">
                    {completingOrder.customerName}
                  </strong>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-ink-muted">Total Diterima</span>
                  <strong className="font-display text-base text-pine">
                    {formatRupiah(completingOrder.grandTotal)}
                  </strong>
                </div>
                <p className="mt-2 text-[11px] text-ink-muted">
                  Stok asli akan terpotong otomatis, struk resmi tercipta, dan
                  masuk ke Laporan Laba serta Shift Kasir aktif (jika terminal
                  terikat).
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-ink">
                  Metode Pembayaran Final
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["CASH", "QRIS", "TRANSFER"] as const).map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      onClick={() => setCompletePaymentMethod(pm)}
                      className={`min-h-11 rounded-xl border text-xs font-extrabold transition ${
                        completePaymentMethod === pm
                          ? "border-pine bg-pine text-white"
                          : "border-canvas-border bg-white text-ink"
                      }`}
                    >
                      {pm === "CASH" ? "Tunai/COD" : pm}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="complete-ref-input"
                  className="mb-1 block text-xs font-bold text-ink-muted"
                >
                  No. Referensi Transfer / QRIS (Opsional)
                </label>
                <input
                  id="complete-ref-input"
                  type="text"
                  value={completePaymentRef}
                  onChange={(e) => setCompletePaymentRef(e.target.value)}
                  placeholder="Contoh: Mutasi BCA 13:45"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                />
              </div>

              <div>
                <label
                  htmlFor="complete-notes-input"
                  className="mb-1 block text-xs font-bold text-ink-muted"
                >
                  Catatan Penyelesaian (Opsional)
                </label>
                <input
                  id="complete-notes-input"
                  type="text"
                  value={completeNotes}
                  onChange={(e) => setCompleteNotes(e.target.value)}
                  placeholder="Contoh: Diterima langsung oleh pemesan"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompletingOrder(null)}
                  className="min-h-11 rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink hover:bg-surface-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingComplete}
                  className="min-h-11 rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover disabled:opacity-50"
                >
                  {submittingComplete
                    ? "Memproses..."
                    : "Selesaikan & Catat Sale"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Batalkan Pesanan */}
      {cancellingOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-order-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161b18]/65 p-4"
        >
          <div className="ledger-enter w-full max-w-md overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-canvas-border px-5 py-4">
              <h2
                id="cancel-order-title"
                className="font-display text-base font-extrabold text-red-800"
              >
                Batalkan Pesanan {cancellingOrder.orderNumber}
              </h2>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setCancellingOrder(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="space-y-4 p-5">
              <p className="text-xs text-ink-muted">
                {cancellingOrder.stockReserved
                  ? "Stok yang sedang ditahan untuk pesanan ini akan langsung dikembalikan ke stok tersedia cabang."
                  : "Pesanan akan ditandai dibatalkan dan tercatat di Audit Log."}
              </p>
              <div>
                <label
                  htmlFor="cancel-reason-input"
                  className="mb-1 block text-xs font-bold text-ink"
                >
                  Alasan Pembatalan *
                </label>
                <textarea
                  id="cancel-reason-input"
                  rows={2}
                  required
                  minLength={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Contoh: Pembeli membatalkan / stok fisik rusak / alamat di luar jangkauan"
                  className="w-full rounded-xl border border-canvas-border bg-white px-3.5 py-2.5 text-sm text-ink focus:border-pine"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancellingOrder(null)}
                  className="min-h-11 rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={submittingCancel}
                  className="min-h-11 rounded-xl bg-red-700 px-4 text-xs font-extrabold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {submittingCancel ? "Membatalkan..." : "Ya, Batalkan Pesanan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cetak Slip Pengambilan / Nota Online 80mm */}
      {printingOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-slip-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161b18]/65 p-4"
        >
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-canvas-border px-4 py-3 print:hidden">
              <h2
                id="print-slip-title"
                className="text-sm font-extrabold text-ink"
              >
                Slip Pesanan Online (80mm)
              </h2>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setPrintingOrder(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div
              id="printable-receipt"
              className="space-y-2.5 p-5 font-mono text-xs text-black"
            >
              <div className="border-b border-dashed border-black/40 pb-2 text-center">
                <div className="text-sm font-extrabold uppercase">
                  {printingOrder.tenantName}
                </div>
                <div>
                  [{printingOrder.storeCode}] {printingOrder.storeName}
                </div>
                <div className="mt-1 font-bold">
                  {printingOrder.status === "COMPLETED"
                    ? "STRUK PESANAN ONLINE"
                    : "SLIP PENGAMBILAN BARANG"}
                </div>
              </div>

              <div className="space-y-0.5 border-b border-dashed border-black/40 pb-2 text-[11px]">
                <div>Kode: {printingOrder.orderNumber}</div>
                {printingOrder.linkedReceiptNumber && (
                  <div>Struk: {printingOrder.linkedReceiptNumber}</div>
                )}
                <div>Waktu: {printingOrder.createdAtJakarta}</div>
                <div>
                  Layanan:{" "}
                  {printingOrder.fulfillmentType === "DELIVERY"
                    ? "ANTAR KURIR"
                    : "AMBIL DI TOKO"}
                </div>
                <div>Pemesan: {printingOrder.customerName}</div>
                <div>WA: {printingOrder.customerPhone}</div>
                {printingOrder.deliveryAddress && (
                  <div>Alamat: {printingOrder.deliveryAddress}</div>
                )}
                {printingOrder.deliveryNotes && (
                  <div>Catatan: {printingOrder.deliveryNotes}</div>
                )}
              </div>

              <div className="space-y-1.5 border-b border-dashed border-black/40 pb-2 text-[11px]">
                {printingOrder.items.map((item) => (
                  <div key={item.id}>
                    <div className="font-bold">{item.productName}</div>
                    <div className="flex justify-between">
                      <span>
                        {Number(item.qty)} {item.unitName} x{" "}
                        {formatRupiah(item.unitPrice)}
                      </span>
                      <span>{formatRupiah(item.lineTotal)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatRupiah(printingOrder.subtotal)}</span>
                </div>
                {Number(printingOrder.deliveryFee) > 0 && (
                  <div className="flex justify-between">
                    <span>Ongkir</span>
                    <span>{formatRupiah(printingOrder.deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs font-extrabold">
                  <span>TOTAL ({printingOrder.paymentMethod})</span>
                  <span>{formatRupiah(printingOrder.grandTotal)}</span>
                </div>
                <div className="pt-1 text-center text-[10px]">
                  Status:{" "}
                  {printingOrder.paymentStatus === "PAID"
                    ? "LUNAS"
                    : "TAGIH SAAT SERAH TERIMA"}
                </div>
              </div>
            </div>

            <div className="flex gap-2 border-t border-canvas-border p-4 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-pine px-4 text-xs font-extrabold text-white hover:bg-pine-deep"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Cetak 80mm</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintingOrder(null)}
                className="min-h-11 rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
