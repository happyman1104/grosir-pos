"use client";

import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  MessageCircle,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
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
import { CustomerAppShell } from "@/components/shop/CustomerAppShell";
import {
  getOnlineOrderStatusLabel,
  getPaymentMethodLabel,
  normalizeWhatsappNumber,
} from "@/features/o2o/calculations";
import type {
  ConsumerOrderFilter,
  ReorderPayloadDTO,
  VerifiedConsumerContext,
} from "@/types/consumer";
import type { OnlineOrderDTO } from "@/types/o2o";

const REORDER_STORAGE_KEY = "grosirpos_reorder_payload";
const PAGE_SIZE = 20;

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export default function ConsumerOrdersPage() {
  const router = useRouter();
  const [consumer, setConsumer] = useState<VerifiedConsumerContext | null>(
    null,
  );
  const [isGuest, setIsGuest] = useState(false);
  const [orders, setOrders] = useState<OnlineOrderDTO[]>([]);
  const [counts, setCounts] = useState({
    activeCount: 0,
    completedCount: 0,
    cancelledCount: 0,
    allCount: 0,
  });
  const [filter, setFilter] = useState<ConsumerOrderFilter>("ACTIVE");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listLoading, setListLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [guestTrackCode, setGuestTrackCode] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadData = useCallback(
    async (
      nextFilter: ConsumerOrderFilter,
      nextQuery: string,
      options?: { silent?: boolean; appendOffset?: number },
    ) => {
      const reqId = ++seqRef.current;
      const appendOffset = options?.appendOffset ?? 0;
      const isAppend = appendOffset > 0;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (isAppend) {
        setLoadingMore(true);
      } else if (options?.silent) {
        setRefreshing(true);
      } else if (hasLoadedOnceRef.current) {
        setListLoading(true);
      } else {
        setLoading(true);
      }
      setFetchError(null);

      try {
        const params = new URLSearchParams({
          status: nextFilter,
          limit: String(PAGE_SIZE),
          offset: String(appendOffset),
        });
        if (nextQuery) {
          params.set("q", nextQuery);
        }

        const ordersFetch = fetch(`/api/consumer/orders?${params.toString()}`, {
          signal: controller.signal,
        });
        const meFetch = !hasLoadedOnceRef.current || options?.silent
          ? fetch("/api/consumer/auth/me", { signal: controller.signal })
          : Promise.resolve(null);

        const [meRes, ordersRes] = await Promise.all([meFetch, ordersFetch]);

        if (reqId !== seqRef.current) return;

        if (meRes?.status === 401 || ordersRes.status === 401) {
          setIsGuest(true);
          setConsumer(null);
          return;
        }

        setIsGuest(false);
        const [meJson, ordersJson] = await Promise.all([
          meRes ? meRes.json() : Promise.resolve(null),
          ordersRes.json(),
        ]);

        if (reqId !== seqRef.current) return;

        if (!ordersRes.ok || !ordersJson.success) {
          setFetchError(
            ordersJson.message ?? "Gagal memuat daftar pesanan Anda.",
          );
          return;
        }

        if (meRes?.ok && meJson?.success) {
          setConsumer(meJson.data as VerifiedConsumerContext);
        }
        const incoming = (ordersJson.data.orders ?? []) as OnlineOrderDTO[];
        setOrders((prev) => (isAppend ? [...prev, ...incoming] : incoming));
        setCounts(ordersJson.data.counts);
        setHasMore(Boolean(ordersJson.data.hasMore));
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (reqId !== seqRef.current) return;
        setFetchError(
          "Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.",
        );
      } finally {
        if (reqId === seqRef.current) {
          setLoading(false);
          setListLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    loadData(filter, searchQuery);
  }, [filter, searchQuery, loadData]);

  async function handleCancelOrder(order: OnlineOrderDTO) {
    if (cancellingId) return;
    setCancellingId(order.id);
    setActionFeedback(null);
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
        setActionFeedback({
          type: "error",
          text: json.message ?? "Gagal membatalkan pesanan.",
        });
        return;
      }
      setConfirmCancelId(null);
      setActionFeedback({
        type: "success",
        text: json.message ?? `Pesanan ${order.orderNumber} dibatalkan.`,
      });
      await loadData(filter, searchQuery, { silent: true });
    } catch {
      setActionFeedback({
        type: "error",
        text: "Gagal terhubung ke server saat membatalkan pesanan.",
      });
    } finally {
      setCancellingId(null);
    }
  }

  function handleReorder(order: OnlineOrderDTO) {
    const payload: ReorderPayloadDTO = {
      tenantSlug: order.tenantSlug,
      storeId: order.storeId,
      sourceOrderNumber: order.orderNumber,
      items: order.items.map((it) => ({
        productId: it.productId,
        productUnitId: it.productUnitId,
        qty: it.qty,
        productName: it.productName,
      })),
    };

    try {
      window.sessionStorage.setItem(
        REORDER_STORAGE_KEY,
        JSON.stringify(payload),
      );
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }

    router.push(
      `/shop/${encodeURIComponent(order.tenantSlug)}?storeId=${encodeURIComponent(order.storeId)}&reorder=1`,
    );
  }

  function handleGuestTrackSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = guestTrackCode.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/track/${encodeURIComponent(cleaned)}`);
  }

  if (loading) {
    return (
      <CustomerAppShell activeTab="orders" initialConsumer={null}>
        <div className="mx-auto max-w-4xl space-y-4 px-4 py-8">
          <div className="skeleton-bar h-28 rounded-2xl" />
          <div className="skeleton-bar h-56 rounded-2xl" />
        </div>
      </CustomerAppShell>
    );
  }

  if (isGuest) {
    return (
      <CustomerAppShell activeTab="orders" initialConsumer={null}>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-xl space-y-5 px-4 py-10"
        >
          <div className="rounded-2xl border border-canvas-border bg-white p-7 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-pine text-white">
              <ClipboardList className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-4 text-xl font-extrabold text-ink">
              Lihat Riwayat &amp; Status Pesanan Anda
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">
              Masuk dengan nomor WhatsApp Anda untuk melihat semua pesanan tanpa
              menghafal kode, atau pesan lagi belanjaan sebelumnya dalam 1 klik.
            </p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              <Link
                href="/shop/login?redirect=/shop/orders"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover"
              >
                Masuk Akun Pembeli
              </Link>
              <Link
                href="/shop/register?redirect=/shop/orders"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-canvas-border bg-white px-5 text-xs font-bold text-ink hover:border-pine hover:bg-surface-muted"
              >
                Daftar Baru
              </Link>
            </div>
          </div>

          {/* Opsi Lacak Cepat Tanpa Login */}
          <div className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs">
            <h2 className="font-display text-sm font-extrabold text-ink">
              Belanja tanpa akun? Lacak lewat Kode Pesanan
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Masukkan kode yang muncul setelah checkout (contoh: ORD-PST-...).
            </p>
            <form
              onSubmit={handleGuestTrackSubmit}
              className="mt-3 flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                required
                aria-label="Kode pesanan"
                value={guestTrackCode}
                onChange={(e) =>
                  setGuestTrackCode(e.target.value.toUpperCase())
                }
                placeholder="ORD-..."
                className="min-h-11 flex-1 rounded-xl border border-canvas-border bg-[#faf7f2] px-3.5 font-mono text-sm font-bold text-ink focus:border-pine focus:bg-white"
              />
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-pine px-5 text-xs font-extrabold text-white hover:bg-pine-deep"
              >
                Cek Status
              </button>
            </form>
          </div>
        </main>
      </CustomerAppShell>
    );
  }

  return (
    <CustomerAppShell activeTab="orders" initialConsumer={consumer}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-4xl space-y-5 px-3 py-5 sm:px-6 sm:py-7"
      >
        {/* Header Deep Pine */}
        <section className="rounded-2xl bg-pine p-5 text-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-mono text-xs font-bold text-[#f3b699]">
                RIWAYAT BELANJA ONLINE
              </div>
              <h1 className="font-display mt-1 text-2xl font-extrabold text-white">
                Pesanan Saya
              </h1>
              <p className="mt-0.5 text-xs text-[#d8ede4]">
                Pantau progres pengiriman dan pesan ulang belanjaan sebelumnya.
              </p>
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadData(filter, searchQuery, { silent: true })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Segarkan</span>
            </button>
          </div>
        </section>

        {actionFeedback && (
          <div
            role={actionFeedback.type === "error" ? "alert" : "status"}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${
              actionFeedback.type === "success"
                ? "border-emerald-200 bg-pine-tint text-pine"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {actionFeedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{actionFeedback.text}</span>
            </div>
            <button
              type="button"
              aria-label="Tutup pemberitahuan"
              onClick={() => setActionFeedback(null)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Pencarian & Tab Status */}
        <div className="space-y-3">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="search"
              aria-label="Cari nomor pesanan, nama toko, atau produk"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari kode pesanan, nama toko, atau nama barang..."
              className="min-h-11 w-full rounded-xl border border-canvas-border bg-white pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-pine"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter status pesanan"
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {(
              [
                {
                  key: "ACTIVE",
                  label: `Sedang Berjalan (${counts.activeCount})`,
                },
                {
                  key: "COMPLETED",
                  label: `Selesai (${counts.completedCount})`,
                },
                {
                  key: "CANCELLED",
                  label: `Dibatalkan (${counts.cancelledCount})`,
                },
                { key: "ALL", label: `Semua (${counts.allCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                onClick={() => setFilter(tab.key)}
                className={`min-h-11 shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                  filter === tab.key
                    ? "bg-pine text-white"
                    : "border border-canvas-border bg-white text-ink hover:border-pine"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Daftar Pesanan */}
        {fetchError ? (
          <section
            role="alert"
            className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-2xs"
          >
            <AlertCircle
              className="mx-auto h-10 w-10 text-red-700"
              aria-hidden="true"
            />
            <h2 className="font-display mt-3 text-base font-extrabold text-ink">
              Gagal Memuat Pesanan
            </h2>
            <p className="mt-1 text-xs text-ink-muted">{fetchError}</p>
            <button
              type="button"
              onClick={() => loadData(filter, searchQuery)}
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-pine px-5 text-xs font-extrabold text-white hover:bg-pine-deep"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Coba Lagi</span>
            </button>
          </section>
        ) : listLoading ? (
          <div className="space-y-4">
            <div className="skeleton-bar h-40 rounded-2xl" />
            <div className="skeleton-bar h-40 rounded-2xl" />
          </div>
        ) : orders.length === 0 ? (
          <section className="rounded-2xl border border-canvas-border bg-white p-10 text-center shadow-2xs">
            <Package
              className="mx-auto h-10 w-10 text-ink-muted"
              aria-hidden="true"
            />
            <h2 className="font-display mt-3 text-base font-extrabold text-ink">
              Belum ada pesanan pada kategori ini
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Mulai belanja kebutuhan harian atau stok warung langsung ke toko
              grosir favorit Anda.
            </p>
            <Link
              href="/shop"
              className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover"
            >
              Lihat Daftar Toko
            </Link>
          </section>
        ) : (
          <section className="space-y-4">
            {orders.map((order) => {
              const storeWa = normalizeWhatsappNumber(order.storeWhatsapp);
              const trackHref = order.publicToken
                ? `/track/${encodeURIComponent(order.orderNumber)}?t=${encodeURIComponent(order.publicToken)}`
                : `/track/${encodeURIComponent(order.orderNumber)}`;

              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs"
                >
                  <div className="ledger-divider flex flex-wrap items-start justify-between gap-2 bg-[#faf7f2] px-4 py-3.5 sm:px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-extrabold text-ink">
                          {order.tenantName}
                        </span>
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                          [{order.storeCode}] {order.storeName}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <span className="font-mono font-bold text-ink">
                          {order.orderNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{order.createdAtJakarta}</span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-extrabold ${
                        order.status === "CANCELLED"
                          ? "bg-red-100 text-red-800"
                          : order.status === "COMPLETED"
                            ? "bg-pine text-white"
                            : "bg-copper text-white"
                      }`}
                    >
                      {order.fulfillmentType === "DELIVERY" ? (
                        <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ShoppingBag
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      )}
                      <span>{getOnlineOrderStatusLabel(order.status)}</span>
                    </span>
                  </div>

                  {/* Ringkasan Item */}
                  <div className="divide-y divide-dashed divide-[#dcd4c3] px-4 py-1 sm:px-5">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-bold text-ink">
                            {item.productName}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            {Number(item.qty)} {item.unitName} ×{" "}
                            {formatRupiah(item.unitPrice)}
                          </div>
                        </div>
                        <div className="shrink-0 font-extrabold tabular-nums text-ink">
                          {formatRupiah(item.lineTotal)}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Footer Total & Tombol Aksi */}
                  <div className="flex flex-col justify-between gap-3 border-t border-canvas-border bg-[#faf7f2]/70 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                    <div>
                      <div className="text-[11px] font-semibold text-ink-muted">
                        Total (
                        {getPaymentMethodLabel(
                          order.paymentMethod,
                          order.fulfillmentType,
                        )}{" "}
                        ·{" "}
                        {order.fulfillmentType === "DELIVERY"
                          ? "Antar Kurir"
                          : "Ambil di Toko"}
                        )
                      </div>
                      <div className="font-display text-lg font-extrabold tabular-nums text-pine">
                        {formatRupiah(order.grandTotal)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {order.status === "NEW" &&
                        (confirmCancelId === order.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={cancellingId === order.id}
                              onClick={() => handleCancelOrder(order)}
                              className="inline-flex min-h-11 items-center rounded-xl bg-red-600 px-3 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {cancellingId === order.id
                                ? "Membatalkan..."
                                : "Yakin Batalkan?"}
                            </button>
                            <button
                              type="button"
                              disabled={cancellingId === order.id}
                              onClick={() => setConfirmCancelId(null)}
                              className="inline-flex min-h-11 items-center rounded-xl border border-canvas-border bg-white px-3 text-xs font-bold text-ink hover:bg-surface-muted"
                            >
                              Tidak
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(order.id)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-bold text-red-700 transition hover:bg-red-50"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Batalkan</span>
                          </button>
                        ))}

                      <Link
                        href={trackHref}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
                      >
                        <ExternalLink
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>Lacak Detail</span>
                      </Link>

                      {storeWa && order.status !== "CANCELLED" && (
                        <a
                          href={`https://wa.me/${storeWa}?text=${encodeURIComponent(`Halo ${order.tenantName}, saya ingin menanyakan pesanan ${order.orderNumber}.`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
                        >
                          <MessageCircle
                            className="h-3.5 w-3.5 text-pine"
                            aria-hidden="true"
                          />
                          <span>Chat Toko</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleReorder(order)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pesan Lagi</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() =>
                    loadData(filter, searchQuery, {
                      appendOffset: orders.length,
                    })
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-canvas-border bg-white px-6 text-xs font-extrabold text-ink transition hover:border-pine hover:bg-surface-muted disabled:opacity-50"
                >
                  {loadingMore ? "Memuat Pesanan..." : "Muat Lebih Banyak"}
                </button>
              </div>
            )}
          </section>
        )}
      </main>
    </CustomerAppShell>
  );
}
