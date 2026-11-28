"use client";

import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Store,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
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
            "Login gagal. Periksa akun Anda.",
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
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4 sm:p-6">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg lg:grid-cols-12">
        {/* Panel Kiri: Identitas & Keunggulan Sistem */}
        <div className="flex flex-col justify-between bg-linear-to-br from-slate-900 via-emerald-950 to-slate-900 p-8 text-white lg:col-span-5 lg:p-10">
          <div>
            <div className="inline-flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2 backdrop-blur-xs">
              <Store className="h-5 w-5 text-emerald-400" />
              <span className="text-base font-extrabold tracking-tight">
                Grosir<span className="text-emerald-400">POS</span>
              </span>
            </div>

            <h2 className="mt-8 text-2xl font-bold leading-snug">
              Kelola Toko Kelontong &amp; Grosir Lebih Cepat dan Akurat.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Dirancang khusus untuk operasional toko eceran, agen sembako, dan
              grosir multi-cabang di Indonesia.
            </p>

            <ul className="mt-8 space-y-3.5 text-sm text-slate-200">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Multi-satuan otomatis (Pcs, Renceng, Dus, Kg)</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Harga grosir bertingkat &amp; manajemen pelanggan</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Transaksi kasir tetap berjalan meski internet putus</span>
              </li>
            </ul>
          </div>

          <div className="mt-10 flex items-center gap-2 border-t border-white/10 pt-5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Isolasi Multi-Outlet &amp; Audit Log Terenkripsi</span>
          </div>
        </div>

        {/* Panel Kanan: Form Login */}
        <div className="flex flex-col justify-center p-8 sm:p-10 lg:col-span-7">
          <div className="mb-7">
            <h1 className="text-2xl font-extrabold text-slate-900">
              Masuk ke Akun Toko
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Masukkan email dan kata sandi Anda untuk membuka kasir atau dasbor
              manajemen.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-semibold text-red-700"
            >
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
              >
                Email Pengguna
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@tokoanda.com"
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pr-4 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-700"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pr-12 pl-10 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {loading ? "Memverifikasi Akun..." : "Masuk ke Sistem"}
            </button>
          </form>

          <div className="mt-7 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
            Belum memiliki akun toko?{" "}
            <Link
              href="/register"
              className="font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
            >
              Daftarkan Toko Baru
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
