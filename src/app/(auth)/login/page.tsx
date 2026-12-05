"use client";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Store,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";

const LOGIN_BARCODE_BARS = [
  2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 2, 1, 3, 1, 1, 2, 2, 1, 3, 1, 2, 1, 1, 2,
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reason = new URLSearchParams(window.location.search).get("reason");
    if (reason !== "expired") return;

    let cancelled = false;
    fetch("/api/auth/me")
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          router.replace("/dashboard");
          return;
        }
        setSessionExpired(true);
      })
      .catch(() => {
        if (!cancelled) {
          setSessionExpired(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setSessionExpired(false);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        setErrorMessage(
          result.issues?.[0]?.message ??
            result.message ??
            "Login gagal. Periksa email dan kata sandi Anda.",
        );
        return;
      }

      let nextPath = "/dashboard";
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const rawRedirect = params.get("redirect");
        if (
          rawRedirect &&
          rawRedirect.startsWith("/") &&
          !rawRedirect.startsWith("//") &&
          !rawRedirect.startsWith("/login") &&
          !rawRedirect.startsWith("/register")
        ) {
          nextPath = rawRedirect;
        }
      }

      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMessage("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-grosir-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Lompat ke form masuk
      </a>

      {/* Bar Navigasi Ringkas */}
      <header className="border-b border-canvas-border bg-[#faf7f2]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-xs font-bold text-ink transition hover:bg-surface-muted"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <div className="flex items-center gap-2">
            <AmbientMotionToggle variant="light" />
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
            >
              Daftarkan Toko Baru
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12"
      >
        <div className="ledger-enter grid w-full max-w-4xl overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-md lg:grid-cols-12">
          {/* Panel Kiri: Identitas Deep Pine + Ilustrasi Toko Grosir */}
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
                href="/"
                className="inline-flex min-h-11 items-center gap-2.5 rounded-xl focus-visible:outline-white"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-copper text-white shadow-xs">
                  <Store className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-display text-base font-extrabold leading-tight tracking-tight text-white">
                    Grosir<span className="text-[#f3b699]">POS</span>
                  </div>
                  <div className="text-[11px] font-semibold text-[#d8ede4]">
                    Nusantara Ledger
                  </div>
                </div>
              </Link>

              <h2 className="font-display mt-6 text-xl font-extrabold leading-snug text-white sm:text-2xl">
                Lanjutkan operasional kasir dan pantau stok cabang.
              </h2>
              <p className="mt-2.5 text-xs leading-relaxed text-[#d8ede4] sm:text-sm">
                Masuk menggunakan akun Owner, Admin, Kasir, atau Staf Gudang
                yang terdaftar pada toko Anda.
              </p>

              <ul className="mt-6 space-y-2.5 text-xs font-semibold text-[#d8ede4]">
                <li className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#f3b699]"
                    aria-hidden="true"
                  />
                  <span>Multi-satuan Pcs, Renceng, Dus, dan timbangan Kg</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#f3b699]"
                    aria-hidden="true"
                  />
                  <span>Rekonsiliasi laci shift per terminal dan retur sebagian</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#f3b699]"
                    aria-hidden="true"
                  />
                  <span>Transaksi tetap tersimpan saat internet terputus</span>
                </li>
              </ul>
            </div>

            <div className="relative z-10 mt-8 space-y-3 border-t border-dashed border-white/20 pt-4">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-pine-deep/80 px-3 py-2">
                <span className="font-mono text-[10px] font-bold text-[#d8ede4]">
                  TERMINAL POS SIAP
                </span>
                <div
                  aria-hidden="true"
                  className="relative flex h-5 items-stretch gap-0.5 overflow-hidden rounded bg-white/95 px-2 py-1"
                >
                  {LOGIN_BARCODE_BARS.map((width, index) => (
                    <span
                      key={index}
                      style={{ width: `${width}px` }}
                      className="h-full bg-ink/90"
                    />
                  ))}
                  <span className="barcode-scan-beam pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-copper" />
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#d8ede4]">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-[#f3b699]"
                  aria-hidden="true"
                />
                <span>Isolasi multi-cabang &amp; catatan Audit Log</span>
              </div>
            </div>
          </div>

          {/* Panel Kanan: Form Login */}
          <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <div className="mb-6">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink">
                Masuk ke Akun Toko
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                Masukkan email dan kata sandi Anda untuk membuka dasbor atau
                layar kasir.
              </p>
            </div>

            {sessionExpired && !errorMessage && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold text-amber-900"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Sesi login sebelumnya telah berakhir. Silakan masuk kembali.
                </span>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold text-red-700"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  Email Pengguna
                </label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@tokoanda.id"
                    className="min-h-12 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 pr-4 pl-10 text-sm font-medium text-ink placeholder:text-ink-muted focus:border-pine focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="min-h-12 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 pr-12 pl-10 text-sm font-medium text-ink placeholder:text-ink-muted focus:border-pine focus:bg-white"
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
                {loading ? "Memverifikasi Akun..." : "Masuk ke Sistem"}
              </button>
            </form>

            <div className="mt-6 space-y-2 border-t border-dashed border-[#cfc5b0] pt-5 text-center text-xs text-ink-muted">
              <p>
                Belum memiliki akun toko?{" "}
                <Link
                  href="/register"
                  className="font-extrabold text-copper-ink hover:underline"
                >
                  Daftarkan Toko Baru
                </Link>
              </p>
              <p className="text-[11px] text-ink-muted">
                Kasir atau staf lupa sandi? Minta reset melalui Owner atau Admin
                di menu Pengaturan Staf.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
