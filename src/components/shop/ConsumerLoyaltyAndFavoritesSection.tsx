"use client";

import { Award, Heart, Store } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  ConsumerFavoriteProductDTO,
  ConsumerTenantLoyaltyDTO,
} from "@/types/loyalty";

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function ConsumerLoyaltyAndFavoritesSection() {
  const [loyaltyList, setLoyaltyList] = useState<ConsumerTenantLoyaltyDTO[]>(
    [],
  );
  const [favorites, setFavorites] = useState<ConsumerFavoriteProductDTO[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [loyRes, favRes] = await Promise.all([
          fetch("/api/consumer/loyalty"),
          fetch("/api/consumer/favorites"),
        ]);
        const loyJson = await loyRes.json().catch(() => null);
        const favJson = await favRes.json().catch(() => null);
        if (!active) return;
        if (loyRes.ok && loyJson?.success) {
          setLoyaltyList(loyJson.data ?? []);
        }
        if (favRes.ok && favJson?.success) {
          setFavorites(favJson.data ?? []);
        }
      } catch {
        // Abaikan jika gagal memuat bagian sekunder
      } finally {
        if (active) setLoaded(true);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (!loaded) return null;

  return (
    <div className="space-y-4">
      {/* Kartu Poin Member */}
      <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine-tint text-pine">
            <Award className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-sm font-extrabold text-ink">
              Poin Member Saya
            </h2>
            <p className="text-[11px] text-ink-muted">
              Poin terkumpul otomatis dari belanja kasir maupun pesanan online.
            </p>
          </div>
        </div>

        {loyaltyList.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-600">
            Belum ada saldo poin member. Mulai belanja untuk mengumpulkan poin.
          </p>
        ) : (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {loyaltyList.map((item) => (
              <Link
                key={item.tenantId}
                href={`/shop/${item.tenantSlug}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-surface-muted/60 p-3 transition hover:border-emerald-600 hover:bg-emerald-50/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                    <Store className="h-3.5 w-3.5 shrink-0 text-pine" />
                    <span className="truncate">{item.tenantName}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Senilai {formatRupiah(item.estimatedValueRupiah)}
                  </div>
                </div>
                <div className="rounded-lg bg-pine px-2.5 py-1 font-mono text-xs font-extrabold text-white">
                  {item.pointsBalance.toLocaleString("id-ID")} poin
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Kartu Produk Favorit */}
      <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-copper-tint text-copper-ink">
            <Heart className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-sm font-extrabold text-ink">
              Produk Favorit ({favorites.length})
            </h2>
            <p className="text-[11px] text-ink-muted">
              Daftar belanja rutin yang tersimpan pada akun Anda.
            </p>
          </div>
        </div>

        {favorites.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-600">
            Belum ada produk favorit. Tekan ikon hati di etalase toko untuk
            menyimpan barang langganan Anda.
          </p>
        ) : (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {favorites.slice(0, 12).map((fav) => (
              <Link
                key={`${fav.tenantId}-${fav.productId}`}
                href={`/shop/${fav.tenantSlug}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-surface-muted/60 p-3 text-xs transition hover:border-emerald-600"
              >
                <div className="min-w-0">
                  <div className="truncate font-bold text-slate-900">
                    {fav.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">
                    {fav.tenantName} · {fav.category}
                  </div>
                </div>
                <div className="shrink-0 font-extrabold tabular-nums text-pine">
                  {formatRupiah(fav.baseSellPrice)}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
