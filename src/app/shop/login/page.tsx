"use client";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Lock,
  Phone,
  ShoppingBag,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { CustomerAppShell } from "@/components/shop/CustomerAppShell";

function sanitizeConsumerRedirect(rawRedirect: string | null): string {
  if (!rawRedirect) return "/shop";
  if (rawRedirect.includes("\\") || rawRedirect.startsWith("//")) return "/shop";
  const isShopPath =
    rawRedirect === "/shop" ||
    rawRedirect.startsWith("/shop/") ||
    rawRedirect.startsWith("/shop?");
  const isTrackPath =
    rawRedirect === "/track" || rawRedirect.startsWith("/track/");
  if (!isShopPath && !isTrackPath) return "/shop";
  if (
    rawRedirect.startsWith("/shop/login") ||
    rawRedirect.startsWith("/shop/register")
  ) {
    return "/shop";
  }
  return rawRedirect;
}

function ConsumerLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect");
  const safeRedirect = sanitizeConsumerRedirect(rawRedirect);
  const registerHref = rawRedirect
    ? `/shop/register?redirect=${encodeURIComponent(safeRedirect)}`
    : "/shop/register";

  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function checkSession() {
      try {
        const res = await fetch("/api/consumer/auth/me");
        if (!cancelled && res.ok) {
          router.replace(rawRedirect ? safeRedirect : "/shop/account");
        }
      } catch {
        // Tamu tetap di halaman login
      }
    }
    checkSession();
    return () => {
      cancelled = true;
    };
  }, [rawRedirect, safeRedirect, router]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/consumer/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(
          json.issues?.[0]?.message ??
            json.message ??
            "Masuk gagal. Periksa nomor WhatsApp dan kata sandi Anda.",
        );
        return;
      }

      router.push(safeRedirect);
      router.refresh();
    } catch {
      setErrorMsg("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-4xl flex-1 items-center px-3 py-6 sm:px-6 sm:py-10"
    >
      <div className="ledger-enter grid w-full overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-md lg:grid-cols-12">
        {/* Panel Kiri Deep Pine */}
        <div className="relative flex flex-col justify-between overflow-hidden bg-pine p-6 text-white sm:p-8 lg:col-span-5">
          <Image
            src="/images/grosir-ledger-bg.jpg"
            alt=""
            width={1408}
            height={768}
            priority
            sizes="(min-width: 1024px) 42vw, 100vw"
            className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-linear-to-b from-[#0b3b2e]/92 via-[#0b3b2e]/86 to-[#07281f]/95"
          />

          <div className="relative z-10">
            <Link
              href="/shop"
              className="inline-flex min-h-11 items-center gap-2 text-xs font-bold text-[#d8ede4] transition hover:text-white focus-visible:outline-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali ke Daftar Toko</span>
            </Link>

            <h2 className="font-display mt-5 text-xl font-extrabold leading-snug text-white sm:text-2xl">
              Belanja sembako &amp; kulakan warung makin praktis.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#d8ede4] sm:text-sm">
              Masuk sekali dengan nomor WhatsApp untuk menikmati fitur lengkap
              pelanggan:
            </p>

            <ul className="mt-5 space-y-2.5 text-xs font-semibold text-[#d8ede4]">
              <li className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#f3b699]"
                  aria-hidden="true"
                />
                <span>Alamat rumah &amp; warung otomatis terisi saat checkout</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#f3b699]"
                  aria-hidden="true"
                />
                <span>Pantau semua status pesanan tanpa menghafal kode</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#f3b699]"
                  aria-hidden="true"
                />
                <span>Pesan lagi belanjaan rutin hanya dalam 1 klik</span>
              </li>
            </ul>
          </div>

          <div className="relative z-10 mt-6 border-t border-dashed border-white/20 pt-4 text-xs text-[#d8ede4]">
            Pemilik atau kasir toko?{" "}
            <Link
              href="/login"
              className="font-extrabold text-[#f3b699] underline focus-visible:outline-white"
            >
              Masuk Portal Kasir
            </Link>
          </div>
        </div>

        {/* Panel Kanan Form Login */}
        <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-copper-ink">
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AKUN PELANGGAN GROSIRPOS</span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-ink">
              Masuk Akun Pembeli
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Gunakan nomor WhatsApp yang terdaftar saat membuat akun belanja.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold text-red-700"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="consumer-login-phone"
                className="mb-1.5 block text-xs font-bold text-ink"
              >
                Nomor WhatsApp *
              </label>
              <div className="relative">
                <Phone
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
                />
                <input
                  id="consumer-login-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="min-h-12 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 pr-4 pl-10 text-sm font-medium text-ink focus:border-pine focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="consumer-login-password"
                className="mb-1.5 block text-xs font-bold text-ink"
              >
                Kata Sandi *
              </label>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
                />
                <input
                  id="consumer-login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="min-h-12 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 pr-12 pl-10 text-sm font-medium text-ink focus:border-pine focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-12 w-full rounded-xl bg-copper px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] disabled:bg-surface-muted disabled:text-ink-muted"
            >
              {loading ? "Memeriksa Akun..." : "Masuk Sekarang"}
            </button>
          </form>

          <div className="mt-6 border-t border-dashed border-[#cfc5b0] pt-5 text-center text-xs text-ink-muted">
            Belum punya akun pembeli?{" "}
            <Link
              href={registerHref}
              className="font-extrabold text-copper-ink hover:underline"
            >
              Daftar Akun Pembeli
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function ConsumerLoginPage() {
  return (
    <CustomerAppShell activeTab="account">
      <Suspense
        fallback={
          <div className="mx-auto max-w-4xl px-4 py-10">
            <div className="skeleton-bar h-80 rounded-2xl" />
          </div>
        }
      >
        <ConsumerLoginForm />
      </Suspense>
    </CustomerAppShell>
  );
}
