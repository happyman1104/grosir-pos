"use client";

import {
  ClipboardList,
  Package,
  Search,
  ShoppingBag,
  Store,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";
import type { VerifiedConsumerContext } from "@/types/consumer";

interface CustomerAppShellProps {
  children: ReactNode;
  activeTab?: "shop" | "orders" | "account";
  hideMobileBottomNav?: boolean;
  initialConsumer?: VerifiedConsumerContext | null;
}

export function CustomerAppShell({
  children,
  activeTab,
  hideMobileBottomNav = false,
  initialConsumer,
}: CustomerAppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [consumer, setConsumer] = useState<VerifiedConsumerContext | null>(
    initialConsumer ?? null,
  );
  const [showTrackModal, setShowTrackModal] = useState(false);
  const [trackCode, setTrackCode] = useState("");

  useEffect(() => {
    if (initialConsumer !== undefined) {
      setConsumer(initialConsumer);
      return;
    }

    let cancelled = false;
    async function loadMe() {
      try {
        const res = await fetch("/api/consumer/auth/me");
        if (res.status === 401) {
          if (!cancelled) setConsumer(null);
          return;
        }
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json.success) {
          setConsumer(json.data as VerifiedConsumerContext);
        }
      } catch {
        // Tamu tidak perlu pesan error
      }
    }
    loadMe();
    return () => {
      cancelled = true;
    };
  }, [initialConsumer, pathname]);

  useEffect(() => {
    if (!showTrackModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setShowTrackModal(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showTrackModal]);

  const resolvedTab =
    activeTab ??
    (pathname.startsWith("/shop/orders")
      ? "orders"
      : pathname.startsWith("/shop/account") ||
          pathname.startsWith("/shop/login") ||
          pathname.startsWith("/shop/register")
        ? "account"
        : "shop");

  const activeOrdersCount = consumer?.activeOrdersCount ?? 0;

  function handleTrackSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = trackCode.trim().toUpperCase();
    if (!code) return;
    setShowTrackModal(false);
    setTrackCode("");
    router.push(`/track/${encodeURIComponent(code)}`);
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-grosir-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Lompat ke konten utama
      </a>

      {/* Header Sticky Khusus Aplikasi Pelanggan */}
      <header className="sticky top-0 z-30 border-b border-pine-deep bg-pine text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <Link
            href="/shop"
            className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl pr-1 focus-visible:outline-white"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper text-white shadow-xs">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display truncate text-sm font-extrabold leading-tight tracking-tight text-white sm:text-base">
                Grosir<span className="text-[#f3b699]">POS</span> Belanja
              </div>
              <div className="hidden text-[11px] font-semibold text-[#d8ede4] sm:block">
                Pesan Sembako &amp; Grosir Langsung ke Toko
              </div>
            </div>
          </Link>

          <nav
            aria-label="Navigasi pelanggan"
            className="hidden items-center gap-1 md:flex"
          >
            <Link
              href="/shop"
              aria-current={resolvedTab === "shop" ? "page" : undefined}
              className={`flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition focus-visible:outline-white ${
                resolvedTab === "shop"
                  ? "bg-white/15 text-white"
                  : "text-[#d8ede4] hover:bg-white/10 hover:text-white"
              }`}
            >
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Daftar Toko</span>
            </Link>

            <Link
              href="/shop/orders"
              aria-current={resolvedTab === "orders" ? "page" : undefined}
              className={`flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition focus-visible:outline-white ${
                resolvedTab === "orders"
                  ? "bg-white/15 text-white"
                  : "text-[#d8ede4] hover:bg-white/10 hover:text-white"
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pesanan Saya</span>
              {activeOrdersCount > 0 && (
                <span className="rounded-md bg-copper px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                  {activeOrdersCount}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setShowTrackModal(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-[#d8ede4] transition hover:bg-white/10 hover:text-white focus-visible:outline-white"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lacak Kode</span>
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <AmbientMotionToggle variant="dark" compact />

            {consumer ? (
              <Link
                href="/shop/account"
                className="inline-flex min-h-11 max-w-36 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-extrabold text-white transition hover:bg-white/20 focus-visible:outline-white sm:max-w-none"
              >
                <User
                  className="h-3.5 w-3.5 shrink-0 text-[#f3b699]"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {consumer.fullName.split(" ")[0]}
                </span>
              </Link>
            ) : (
              <Link
                href="/shop/login"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-3.5 text-xs font-extrabold text-white transition hover:bg-copper-hover focus-visible:outline-white"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Masuk</span>
              </Link>
            )}

            <Link
              href="/"
              title="Halaman pemilik toko & sistem kasir"
              className="hidden min-h-11 items-center rounded-xl border border-white/15 px-3 text-[11px] font-bold text-[#d8ede4] transition hover:bg-white/10 hover:text-white focus-visible:outline-white lg:inline-flex"
            >
              Portal Toko
            </Link>
          </div>
        </div>
      </header>

      {/* Konten Utama */}
      <div className={`min-w-0 flex-1 ${hideMobileBottomNav ? "pb-28" : "pb-24 md:pb-8"}`}>
        {children}
      </div>

      {/* Bottom Navigation Khusus Pelanggan Mobile (< md) */}
      {!hideMobileBottomNav && (
        <nav
          aria-label="Navigasi aplikasi pelanggan"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-canvas-border bg-[#faf7f2] pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(22,27,24,0.08)] md:hidden"
        >
          <div className="grid grid-cols-4 gap-1 px-1.5 py-1">
            <Link
              href="/shop"
              aria-current={resolvedTab === "shop" ? "page" : undefined}
              className={`flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold transition ${
                resolvedTab === "shop"
                  ? "bg-copper text-white"
                  : "text-ink active:bg-surface-muted"
              }`}
            >
              <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Belanja</span>
            </Link>

            <Link
              href="/shop/orders"
              aria-current={resolvedTab === "orders" ? "page" : undefined}
              className={`relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold transition ${
                resolvedTab === "orders"
                  ? "bg-copper text-white"
                  : "text-ink active:bg-surface-muted"
              }`}
            >
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Pesanan</span>
              {activeOrdersCount > 0 && (
                <span
                  aria-label={`${activeOrdersCount} pesanan aktif`}
                  className="absolute top-1.5 right-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-pine px-1 font-mono text-[9px] font-extrabold text-white"
                >
                  {activeOrdersCount}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setShowTrackModal(true)}
              className="flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold text-ink transition active:bg-surface-muted"
            >
              <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Lacak</span>
            </button>

            <Link
              href={consumer ? "/shop/account" : "/shop/login"}
              aria-current={resolvedTab === "account" ? "page" : undefined}
              className={`flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold transition ${
                resolvedTab === "account"
                  ? "bg-copper text-white"
                  : "text-ink active:bg-surface-muted"
              }`}
            >
              <User className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {consumer ? "Akun" : "Masuk"}
              </span>
            </Link>
          </div>
        </nav>
      )}

      {/* Modal Lacak Kode Pesanan */}
      {showTrackModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-track-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161b18]/65 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTrackModal(false);
          }}
        >
          <div className="ledger-enter w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="customer-track-title"
                className="font-display text-base font-extrabold text-ink"
              >
                Lacak Status Pesanan
              </h2>
              <button
                type="button"
                aria-label="Tutup modal lacak pesanan"
                onClick={() => setShowTrackModal(false)}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Masukkan nomor pesanan (contoh: ORD-PST-261201-7K3M) atau{" "}
              <Link
                href="/shop/orders"
                onClick={() => setShowTrackModal(false)}
                className="font-bold text-copper-ink underline"
              >
                lihat di Pesanan Saya
              </Link>
              .
            </p>
            <form onSubmit={handleTrackSubmit} className="mt-4 space-y-3">
              <input
                type="text"
                required
                aria-label="Kode pesanan"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value.toUpperCase())}
                placeholder="ORD-..."
                className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] px-3.5 font-mono text-sm font-bold text-ink focus:border-pine focus:bg-white"
              />
              <button
                type="submit"
                className="min-h-11 w-full rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover"
              >
                Cek Status Sekarang
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
