"use client";

import { AlertCircle, ArrowLeft, Eye, EyeOff, Store } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";

export default function RegisterPage() {
  const router = useRouter();
  const [tenantName, setTenantName] = useState("");
  const [tenantSlug, setTenantSlug] = useState("");
  const [businessType, setBusinessType] = useState("HYBRID");
  const [storeCode, setStoreCode] = useState("PST");
  const [storeName, setStoreName] = useState("Cabang Utama");
  const [ownerFullName, setOwnerFullName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function handleTenantNameChange(value: string) {
    setTenantName(value);
    const autoSlug = value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50)
      .replace(/-+$/, "");
    setTenantSlug(autoSlug);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantName,
          tenantSlug,
          businessType,
          storeCode,
          storeName,
          ownerFullName,
          ownerEmail,
          ownerPhone: ownerPhone || undefined,
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        setErrorMessage(
          result.issues?.[0]?.message ?? result.message ?? "Pendaftaran gagal.",
        );
        return;
      }

      router.push("/dashboard");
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
        Lompat ke form pendaftaran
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
              href="/login"
              className="inline-flex min-h-11 items-center rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
            >
              Sudah Punya Akun? Masuk
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-10"
      >
        <div className="ledger-enter w-full max-w-2xl overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-md">
          <div className="relative overflow-hidden bg-pine px-6 py-5 text-white sm:px-8">
            <Image
              src="/images/grosir-ledger-bg.jpg"
              alt=""
              width={1408}
              height={768}
              priority
              sizes="(min-width: 768px) 672px, 100vw"
              className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-30"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0b3b2e]/95 via-[#0b3b2e]/88 to-[#0b3b2e]/72"
            />
            <div className="relative z-10 flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-copper text-white shadow-xs">
                <Store className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                  Daftarkan Toko Baru
                </h1>
                <p className="mt-0.5 text-xs text-[#d8ede4] sm:text-sm">
                  Buat akun pemilik toko (Owner) dan cabang utama secara
                  mandiri.
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8">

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

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Bagian 1: Identitas Toko & Cabang Utama */}
            <div className="space-y-3.5">
              <div className="text-xs font-extrabold text-slate-900">
                1. Identitas Toko &amp; Cabang Utama
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-tenant-name"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Nama Toko / Usaha *
                  </label>
                  <input
                    id="reg-tenant-name"
                    type="text"
                    required
                    value={tenantName}
                    onChange={(e) => handleTenantNameChange(e.target.value)}
                    placeholder="Contoh: Toko Sumber Rezeki"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-tenant-slug"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Kode Unik Toko (Slug) *
                  </label>
                  <input
                    id="reg-tenant-slug"
                    type="text"
                    required
                    value={tenantSlug}
                    onChange={(e) =>
                      setTenantSlug(e.target.value.toLowerCase())
                    }
                    placeholder="toko-sumber-rezeki"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="reg-business-type"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Tipe Usaha
                  </label>
                  <select
                    id="reg-business-type"
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-700"
                  >
                    <option value="HYBRID">Kelontong &amp; Grosir</option>
                    <option value="KELONTONG">Eceran / Kelontong</option>
                    <option value="GROSIR">Grosir / Agen</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="reg-store-code"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Kode Cabang Utama *
                  </label>
                  <input
                    id="reg-store-code"
                    type="text"
                    required
                    value={storeCode}
                    onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                    placeholder="PST"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm font-bold uppercase text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-store-name"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Nama Cabang Utama *
                  </label>
                  <input
                    id="reg-store-name"
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Cabang Pusat"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>
              </div>
            </div>

            {/* Bagian 2: Akun Pemilik (Owner) */}
            <div className="space-y-3.5 border-t border-slate-200 pt-5">
              <div className="text-xs font-extrabold text-slate-900">
                2. Akun Pemilik Toko (Owner)
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-owner-name"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Nama Lengkap Pemilik *
                  </label>
                  <input
                    id="reg-owner-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={ownerFullName}
                    onChange={(e) => setOwnerFullName(e.target.value)}
                    placeholder="Nama lengkap Anda"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-owner-phone"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    No. WhatsApp (Opsional)
                  </label>
                  <input
                    id="reg-owner-phone"
                    type="text"
                    autoComplete="tel"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="081234567890"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-owner-email"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Email Login *
                  </label>
                  <input
                    id="reg-owner-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="email@tokoanda.id"
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-password"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Kata Sandi (Min. 8 Karakter) *
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Buat kata sandi"
                      className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pr-12 pl-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700"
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
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-12 w-full rounded-xl bg-copper px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] disabled:bg-surface-muted disabled:text-ink-muted"
            >
              {loading ? "Mendaftarkan Toko..." : "Buat Akun Toko & Masuk"}
            </button>
          </form>

          <p className="mt-6 border-t border-dashed border-[#cfc5b0] pt-5 text-center text-xs text-ink-muted">
            Sudah punya akun toko?{" "}
            <Link
              href="/login"
              className="font-extrabold text-copper-ink hover:underline"
            >
              Masuk di sini
            </Link>
          </p>
          </div>
        </div>
      </main>
    </div>
  );
}
