"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function handleTenantNameChange(value: string) {
    setTenantName(value);
    const autoSlug = value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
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
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4 py-10">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">
            Daftarkan Toko Baru
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Buat akun pemilik toko (Owner) dan cabang utama secara mandiri
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Nama Toko / Usaha
              </label>
              <input
                type="text"
                required
                value={tenantName}
                onChange={(e) => handleTenantNameChange(e.target.value)}
                placeholder="Contoh: Toko Sumber Rezeki"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Kode Unik Toko (Slug)
              </label>
              <input
                type="text"
                required
                value={tenantSlug}
                onChange={(e) => setTenantSlug(e.target.value.toLowerCase())}
                placeholder="toko-sumber-rezeki"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Tipe Usaha
              </label>
              <select
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
              >
                <option value="HYBRID">Kelontong &amp; Grosir</option>
                <option value="KELONTONG">Eceran / Kelontong</option>
                <option value="GROSIR">Grosir / Agen</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Kode Cabang Utama
              </label>
              <input
                type="text"
                required
                value={storeCode}
                onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                placeholder="PST"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm font-semibold uppercase text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Nama Cabang Utama
              </label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Cabang Pusat"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <hr className="border-slate-200" />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Nama Lengkap Pemilik
              </label>
              <input
                type="text"
                required
                value={ownerFullName}
                onChange={(e) => setOwnerFullName(e.target.value)}
                placeholder="Nama Anda"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                No. WhatsApp (Opsional)
              </label>
              <input
                type="text"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                placeholder="628123456789"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Email Login
              </label>
              <input
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="email@tokoanda.com"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-slate-800">
                Kata Sandi (Min. 6 Karakter)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Buat kata sandi"
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="min-h-12 w-full rounded-lg bg-slate-900 px-4 text-base font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Mendaftarkan Toko..." : "Buat Akun & Masuk"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Sudah punya akun?{" "}
          <Link
            href="/login"
            className="font-bold text-slate-900 underline hover:text-slate-700"
          >
            Masuk di sini
          </Link>
        </p>
      </div>
    </main>
  );
}
