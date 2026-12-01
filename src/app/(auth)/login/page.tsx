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
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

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
    if (reason === "expired") {
      setSessionExpired(true);
    }
  }, []);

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
    <div className="flex min-h-screen flex-col bg-canvas text-slate-900">
      <a href="#main-content" className="skip-link">
        Lompat ke form masuk
      </a>

      {/* Bar Navigasi Ringkas */}
      <header className="border-b border-canvas-border bg-surface-muted">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-xs font-bold text-slate-800 transition hover:bg-white hover:text-emerald-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <Link
            href="/register"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-900 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900"
          >
            Daftarkan Toko Baru
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12"
      >
        <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-sm lg:grid-cols-12">
          {/* Panel Kiri: Identitas Deep Forest Emerald */}
          <div className="flex flex-col justify-between bg-emerald-900 p-6 text-white sm:p-8 lg:col-span-5">
            <div>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center gap-2.5 rounded-xl focus-visible:outline-white"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white ring-1 ring-white/20">
                  <Store className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-base font-extrabold leading-tight tracking-tight text-white">
                    Grosir<span className="text-emerald-200">POS</span>
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-100">
                    Retail &amp; Wholesale
                  </div>
                </div>
              </Link>

              <h2 className="mt-6 text-xl font-extrabold leading-snug text-white sm:text-2xl">
                Lanjutkan operasional kasir dan pantau stok cabang.
              </h2>
              <p className="mt-2.5 text-xs leading-relaxed text-emerald-100 sm:text-sm">
                Masuk menggunakan akun Owner, Admin, Kasir, atau Staf Gudang
                yang terdaftar pada toko Anda.
              </p>

              <ul className="mt-6 space-y-2.5 text-xs font-semibold text-emerald-50">
                <li className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-200"
                    aria-hidden="true"
                  />
                  <span>Multi-satuan Pcs, Renceng, Dus, dan timbangan Kg</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-200"
                    aria-hidden="true"
                  />
                  <span>Rekonsiliasi laci shift kasir dan retur sebagian</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-200"
                    aria-hidden="true"
                  />
                  <span>Transaksi tetap tersimpan saat internet terputus</span>
                </li>
              </ul>
            </div>

            <div className="mt-8 flex items-center gap-2 border-t border-emerald-800 pt-4 text-xs font-semibold text-emerald-100">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-emerald-200"
                aria-hidden="true"
              />
              <span>Isolasi multi-cabang &amp; catatan Audit Log</span>
            </div>
          </div>

          {/* Panel Kanan: Form Login */}
          <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <div className="mb-6">
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                Masuk ke Akun Toko
              </h1>
              <p className="mt-1 text-sm text-slate-600">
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
                  className="mb-1.5 block text-xs font-bold text-slate-700"
                >
                  Email Pengguna
                </label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-600"
                  />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@tokoanda.id"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pr-4 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-bold text-slate-700"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-600"
                  />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pr-12 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Tampilkan kata sandi"
                    }
                    className="absolute top-1/2 right-0.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
                className="min-h-12 w-full rounded-xl bg-emerald-700 px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-700"
              >
                {loading ? "Memverifikasi Akun..." : "Masuk ke Sistem"}
              </button>
            </form>

            <div className="mt-6 space-y-2 border-t border-slate-200 pt-5 text-center text-xs text-slate-600">
              <p>
                Belum memiliki akun toko?{" "}
                <Link
                  href="/register"
                  className="font-extrabold text-emerald-800 hover:underline"
                >
                  Daftarkan Toko Baru
                </Link>
              </p>
              <p className="text-[11px] text-slate-600">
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
