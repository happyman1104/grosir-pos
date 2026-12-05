"use client";

import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  MapPin,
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

function ConsumerRegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect");
  const safeRedirect = sanitizeConsumerRedirect(rawRedirect);
  const loginHref = rawRedirect
    ? `/shop/login?redirect=${encodeURIComponent(safeRedirect)}`
    : "/shop/login";

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [saveInitialAddress, setSaveInitialAddress] = useState(true);
  const [addressLabel, setAddressLabel] = useState("Rumah");
  const [fullAddress, setFullAddress] = useState("");
  const [addressNotes, setAddressNotes] = useState("");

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
        // Tamu tetap di halaman daftar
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
      const trimmedAddr = fullAddress.trim();
      if (saveInitialAddress && trimmedAddr.length > 0 && trimmedAddr.length < 6) {
        setErrorMsg("Alamat lengkap minimal 6 karakter.");
        return;
      }

      const payload = {
        fullName,
        phone,
        email,
        password,
        ...(saveInitialAddress && trimmedAddr.length >= 6
          ? {
              initialAddress: {
                label: addressLabel.trim() || "Rumah",
                fullAddress: trimmedAddr,
                notes: addressNotes.trim(),
              },
            }
          : {}),
      };

      const res = await fetch("/api/consumer/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(
          json.issues?.[0]?.message ??
            json.message ??
            "Pendaftaran gagal. Periksa kembali data Anda.",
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
      className="mx-auto flex w-full max-w-2xl flex-1 items-center px-3 py-6 sm:px-6 sm:py-8"
    >
      <div className="ledger-enter w-full overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-md">
        {/* Header Deep Pine */}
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
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-copper text-white shadow-xs">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-display text-xl font-extrabold text-white sm:text-2xl">
                  Daftar Akun Pembeli
                </h1>
                <p className="mt-0.5 text-xs text-[#d8ede4] sm:text-sm">
                  Simpan alamat kirim &amp; pesan ulang kebutuhan pokok kapan
                  saja.
                </p>
              </div>
            </div>
            <Link
              href={loginHref}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Masuk</span>
            </Link>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          {errorMsg && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold text-red-700"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="creg-name"
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  Nama Lengkap / Nama Warung *
                </label>
                <input
                  id="creg-name"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Bu Ani / Warung Maju"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 px-3.5 text-sm text-ink focus:border-pine focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="creg-phone"
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  Nomor WhatsApp Aktif *
                </label>
                <input
                  id="creg-phone"
                  type="tel"
                  required
                  minLength={8}
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 px-3.5 text-sm text-ink focus:border-pine focus:bg-white"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="creg-email"
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  Email (Opsional)
                </label>
                <input
                  id="creg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@contoh.id"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 px-3.5 text-sm text-ink focus:border-pine focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="creg-password"
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  Kata Sandi (Min. 6 Karakter) *
                </label>
                <div className="relative">
                  <input
                    id="creg-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Buat kata sandi"
                    className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2]/60 pr-12 pl-3.5 text-sm text-ink focus:border-pine focus:bg-white"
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
            </div>

            {/* Simpan Alamat Pertama (Opsional) */}
            <div className="rounded-xl border border-canvas-border bg-[#faf7f2] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-pine">
                  <MapPin className="h-4 w-4 text-copper" aria-hidden="true" />
                  <span>Alamat Pengiriman Pertama (Opsional)</span>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={saveInitialAddress}
                    onChange={(e) => setSaveInitialAddress(e.target.checked)}
                    className="h-4 w-4 rounded border-canvas-border accent-pine"
                  />
                  <span>Simpan sekarang</span>
                </label>
              </div>

              {saveInitialAddress && (
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {["Rumah", "Warung", "Toko", "Kantor"].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setAddressLabel(lbl)}
                        className={`min-h-11 rounded-lg border px-3 text-xs font-bold transition ${
                          addressLabel === lbl
                            ? "border-pine bg-pine text-white"
                            : "border-canvas-border bg-white text-ink"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    required={saveInitialAddress}
                    minLength={6}
                    aria-label="Alamat lengkap pengiriman"
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    placeholder="Jalan, nomor rumah/warung, RT/RW, kelurahan"
                    className="w-full rounded-xl border border-canvas-border bg-white px-3.5 py-2 text-sm text-ink focus:border-pine"
                  />
                  <input
                    type="text"
                    aria-label="Patokan tempat pengiriman"
                    value={addressNotes}
                    onChange={(e) => setAddressNotes(e.target.value)}
                    placeholder="Patokan tempat (misal: Depan SD / Pagar hijau)"
                    className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="min-h-12 w-full rounded-xl bg-copper px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] disabled:bg-surface-muted disabled:text-ink-muted"
            >
              {loading ? "Mendaftarkan Akun..." : "Buat Akun & Mulai Belanja"}
            </button>
          </form>

          <p className="mt-5 border-t border-dashed border-[#cfc5b0] pt-4 text-center text-xs text-ink-muted">
            Sudah pernah mendaftar?{" "}
            <Link
              href={loginHref}
              className="font-extrabold text-copper-ink hover:underline"
            >
              Masuk di sini
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}

export default function ConsumerRegisterPage() {
  return (
    <CustomerAppShell activeTab="account">
      <Suspense
        fallback={
          <div className="mx-auto max-w-2xl px-4 py-10">
            <div className="skeleton-bar h-96 rounded-2xl" />
          </div>
        }
      >
        <ConsumerRegisterForm />
      </Suspense>
    </CustomerAppShell>
  );
}
