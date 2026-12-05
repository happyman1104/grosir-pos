"use client";

import {
  AlertCircle,
  ArrowRight,
  Clock,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Truck,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CustomerAppShell } from "@/components/shop/CustomerAppShell";
import type { PublicShopDirectoryResponseDTO } from "@/types/o2o";

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

const BUSINESS_LABEL: Record<string, string> = {
  HYBRID: "Grosir & Eceran",
  GROSIR: "Agen Grosir",
  KELONTONG: "Toko Kelontong",
};

export default function ShopDirectoryPage() {
  const [directory, setDirectory] =
    useState<PublicShopDirectoryResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedCity, setSelectedCity] = useState("SEMUA");

  const loadShops = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/public/shops");
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFetchError(
          json.message ?? "Daftar toko gagal dimuat. Silakan coba lagi.",
        );
        return;
      }
      setDirectory(json.data as PublicShopDirectoryResponseDTO);
    } catch {
      setFetchError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  const filteredShops = useMemo(() => {
    if (!directory) return [];
    const keyword = search.trim().toLowerCase();
    return directory.shops.filter((shop) => {
      if (
        selectedCity !== "SEMUA" &&
        (shop.city?.trim() ?? "") !== selectedCity
      ) {
        return false;
      }
      if (!keyword) return true;
      return (
        shop.name.toLowerCase().includes(keyword) ||
        (shop.city?.toLowerCase().includes(keyword) ?? false) ||
        (shop.tagline?.toLowerCase().includes(keyword) ?? false) ||
        shop.onlineStores.some((st) =>
          st.name.toLowerCase().includes(keyword),
        )
      );
    });
  }, [directory, search, selectedCity]);

  return (
    <CustomerAppShell activeTab="shop">
      <main id="main-content" tabIndex={-1}>
        {/* Hero Direktori Toko Pelanggan */}
        <section className="relative overflow-hidden border-b border-pine-deep bg-pine text-white">
          <Image
            src="/images/grosir-ledger-bg.jpg"
            alt=""
            width={1408}
            height={768}
            priority
            sizes="100vw"
            className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-40"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0b3b2e]/96 via-[#0b3b2e]/88 to-[#0b3b2e]/68"
          />

          <div className="relative z-10 mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
            <div className="max-w-2xl">
              <div className="font-mono text-xs font-bold text-[#f3b699]">
                BELANJA KEBUTUHAN HARIAN &amp; KULAKAN WARUNG
              </div>
              <h1 className="font-display mt-1.5 text-2xl font-extrabold leading-snug tracking-tight text-white sm:text-4xl">
                Pilih agen sembako atau toko grosir langganan Anda.
              </h1>
              <p className="mt-2.5 text-xs leading-relaxed text-[#d8ede4] sm:text-sm">
                Harga grosir otomatis per Dus atau Renceng langsung dari sistem
                kasir toko. Bisa diantar kurir toko atau ambil sendiri tanpa
                antre.
              </p>

              {/* Pencarian Langsung */}
              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    type="search"
                    aria-label="Cari nama toko, agen sembako, atau kota"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama toko, agen sembako, atau kota..."
                    className="min-h-12 w-full rounded-xl border border-white/20 bg-white pr-4 pl-10 text-sm font-medium text-ink placeholder:text-ink-muted focus:border-copper"
                  />
                </div>
                <Link
                  href="/shop/orders"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                >
                  <span>Pesanan Saya</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Daftar Kota & Grid Toko */}
        <section className="mx-auto max-w-6xl space-y-5 px-3 py-6 sm:px-6">
          {directory && directory.cities.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                aria-pressed={selectedCity === "SEMUA"}
                onClick={() => setSelectedCity("SEMUA")}
                className={`min-h-11 shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                  selectedCity === "SEMUA"
                    ? "bg-pine text-white"
                    : "border border-canvas-border bg-white text-ink hover:border-pine"
                }`}
              >
                Semua Kota ({directory.shops.length})
              </button>
              {directory.cities.map((city) => (
                <button
                  key={city}
                  type="button"
                  aria-pressed={selectedCity === city}
                  onClick={() => setSelectedCity(city)}
                  className={`min-h-11 shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                    selectedCity === city
                      ? "bg-pine text-white"
                      : "border border-canvas-border bg-white text-ink hover:border-pine"
                  }`}
                >
                  {city}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="skeleton-bar h-64 rounded-2xl" />
              ))}
            </div>
          ) : fetchError ? (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-2xs sm:p-10"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="font-display mt-4 text-lg font-extrabold text-ink">
                Gagal Memuat Daftar Toko
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted sm:text-sm">
                {fetchError}
              </p>
              <button
                type="button"
                onClick={loadShops}
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-pine px-5 text-xs font-extrabold text-white transition hover:bg-pine-deep"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          ) : filteredShops.length === 0 ? (
            <div className="rounded-2xl border border-canvas-border bg-white p-8 text-center shadow-2xs sm:p-10">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-copper-tint text-copper-ink">
                <Store className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="font-display mt-4 text-lg font-extrabold text-ink">
                {directory && directory.shops.length > 0
                  ? "Toko tidak ditemukan"
                  : "Belum ada toko yang mengaktifkan etalase online"}
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted sm:text-sm">
                {directory && directory.shops.length > 0
                  ? "Coba ubah kata kunci pencarian atau pilih filter Semua Kota."
                  : "Jika Anda pemilik toko GrosirPOS, aktifkan etalase cabang di menu Pengaturan -> Tab Cabang agar pembeli bisa memesan langsung dari halaman ini."}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                {search || selectedCity !== "SEMUA" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setSelectedCity("SEMUA");
                    }}
                    className="inline-flex min-h-11 items-center rounded-xl bg-pine px-4 text-xs font-extrabold text-white"
                  >
                    Tampilkan Semua Toko
                  </button>
                ) : (
                  <Link
                    href="/settings?tab=stores"
                    className="inline-flex min-h-11 items-center rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover"
                  >
                    Aktifkan Etalase Toko (Pemilik)
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredShops.map((shop) => (
                <article
                  key={shop.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs transition hover:border-pine/60"
                >
                  <div>
                    <div className="ledger-divider bg-[#faf7f2] p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-block rounded-lg bg-pine-tint px-2.5 py-0.5 text-[11px] font-extrabold text-pine">
                            {BUSINESS_LABEL[shop.businessType] ??
                              shop.businessType}
                          </span>
                          <h2 className="font-display mt-2 truncate text-lg font-extrabold text-ink">
                            {shop.name}
                          </h2>
                          {shop.tagline && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                              {shop.tagline}
                            </p>
                          )}
                        </div>
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pine text-white">
                          <Store className="h-5 w-5" aria-hidden="true" />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 p-5 text-xs">
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-ink-muted">
                        {shop.city && (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            <MapPin
                              className="h-3.5 w-3.5 text-copper"
                              aria-hidden="true"
                            />
                            <span>{shop.city}</span>
                          </span>
                        )}
                        {shop.operatingHours && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock
                              className="h-3.5 w-3.5 text-pine"
                              aria-hidden="true"
                            />
                            <span>{shop.operatingHours}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2.5 py-1 text-[11px] font-bold text-ink">
                          <Package
                            className="h-3.5 w-3.5 text-pine"
                            aria-hidden="true"
                          />
                          <span>{shop.productCount} produk</span>
                        </span>

                        {shop.hasDelivery && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-copper-tint px-2.5 py-1 text-[11px] font-bold text-copper-ink">
                            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {Number(shop.lowestDeliveryFee ?? 0) === 0
                                ? "Gratis Ongkir"
                                : `Ongkir mulai ${formatRupiah(shop.lowestDeliveryFee ?? 0)}`}
                            </span>
                          </span>
                        )}

                        {shop.hasPickup && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-pine-tint px-2.5 py-1 text-[11px] font-bold text-pine">
                            <ShoppingBag
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Ambil di Toko</span>
                          </span>
                        )}
                      </div>

                      {shop.lowestFreeDeliveryMin &&
                        Number(shop.lowestDeliveryFee ?? 0) > 0 && (
                          <div className="text-[11px] font-semibold text-pine">
                            Gratis ongkir belanja mulai{" "}
                            {formatRupiah(shop.lowestFreeDeliveryMin)}
                          </div>
                        )}

                      <div className="border-t border-dashed border-[#dcd4c3] pt-2.5 text-[11px] text-ink-muted">
                        {shop.onlineStores.length} cabang online aktif:{" "}
                        <strong className="text-ink">
                          {shop.onlineStores.map((s) => s.name).join(", ")}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 pb-5">
                    <Link
                      href={`/shop/${shop.slug}`}
                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover"
                    >
                      <span>Masuk &amp; Belanja Sekarang</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </CustomerAppShell>
  );
}
