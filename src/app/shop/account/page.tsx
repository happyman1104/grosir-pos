"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LocationPinPicker } from "@/components/o2o/LocationPinPicker";
import { ConsumerLoyaltyAndFavoritesSection } from "@/components/shop/ConsumerLoyaltyAndFavoritesSection";
import { CustomerAppShell } from "@/components/shop/CustomerAppShell";
import type {
  ConsumerAddressDTO,
  VerifiedConsumerContext,
} from "@/types/consumer";

export default function ConsumerAccountPage() {
  const router = useRouter();
  const [consumer, setConsumer] = useState<VerifiedConsumerContext | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingAddrId, setPendingAddrId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form Profil
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Form Ubah Kata Sandi
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Modal Tambah / Edit Alamat
  const [showAddrModal, setShowAddrModal] = useState(false);
  const [editingAddress, setEditingAddress] =
    useState<ConsumerAddressDTO | null>(null);
  const [addrLabel, setAddrLabel] = useState("Rumah");
  const [addrRecipientName, setAddrRecipientName] = useState("");
  const [addrRecipientPhone, setAddrRecipientPhone] = useState("");
  const [addrFullAddress, setAddrFullAddress] = useState("");
  const [addrLatitude, setAddrLatitude] = useState("");
  const [addrLongitude, setAddrLongitude] = useState("");
  const [addrNotes, setAddrNotes] = useState("");
  const [addrIsDefault, setAddrIsDefault] = useState(true);
  const [savingAddr, setSavingAddr] = useState(false);
  const [addrError, setAddrError] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/consumer/auth/me");
      if (res.status === 401) {
        setConsumer(null);
        return;
      }
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFetchError(json.message ?? "Gagal memuat data akun pembeli.");
        return;
      }
      const ctx = json.data as VerifiedConsumerContext;
      setConsumer(ctx);
      setFullName(ctx.fullName);
      setEmail(ctx.email ?? "");
    } catch {
      setFetchError(
        "Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  useEffect(() => {
    if (!showAddrModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setShowAddrModal(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showAddrModal]);

  async function handleSaveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/consumer/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email: email.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message ?? "Gagal menyimpan profil.",
        });
        return;
      }
      setFeedback({ type: "success", text: json.message });
      await loadAccount();
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingPassword) return;
    setFeedback(null);
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: "error",
        text: "Konfirmasi kata sandi baru tidak cocok.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/consumer/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text:
            json.issues?.[0]?.message ??
            json.message ??
            "Gagal memperbarui kata sandi.",
        });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({ type: "success", text: json.message });
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/consumer/auth/logout", { method: "POST" });
      setConsumer(null);
      router.push("/shop");
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Gagal keluar. Silakan coba lagi." });
    } finally {
      setLoggingOut(false);
    }
  }

  function openCreateAddressModal() {
    setEditingAddress(null);
    setAddrLabel("Rumah");
    setAddrRecipientName(consumer?.fullName ?? "");
    setAddrRecipientPhone(consumer?.phone ?? "");
    setAddrFullAddress("");
    setAddrLatitude("");
    setAddrLongitude("");
    setAddrNotes("");
    setAddrIsDefault((consumer?.addresses.length ?? 0) === 0);
    setAddrError(null);
    setShowAddrModal(true);
  }

  function openEditAddressModal(addr: ConsumerAddressDTO) {
    setEditingAddress(addr);
    setAddrLabel(addr.label);
    setAddrRecipientName(addr.recipientName);
    setAddrRecipientPhone(addr.recipientPhone);
    setAddrFullAddress(addr.fullAddress);
    setAddrLatitude(addr.latitude ? String(Number(addr.latitude)) : "");
    setAddrLongitude(addr.longitude ? String(Number(addr.longitude)) : "");
    setAddrNotes(addr.notes ?? "");
    setAddrIsDefault(addr.isDefault);
    setAddrError(null);
    setShowAddrModal(true);
  }

  async function handleSaveAddress(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingAddr(true);
    setAddrError(null);
    try {
      const endpoint = editingAddress
        ? `/api/consumer/addresses/${editingAddress.id}`
        : "/api/consumer/addresses";
      const method = editingAddress ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: addrLabel,
          recipientName: addrRecipientName,
          recipientPhone: addrRecipientPhone,
          fullAddress: addrFullAddress,
          latitude: addrLatitude.trim() || null,
          longitude: addrLongitude.trim() || null,
          notes: addrNotes.trim() || null,
          isDefault: addrIsDefault,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setAddrError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal menyimpan alamat pengiriman.",
        );
        return;
      }
      setShowAddrModal(false);
      setFeedback({ type: "success", text: json.message });
      await loadAccount();
    } catch {
      setAddrError("Gagal terhubung ke server.");
    } finally {
      setSavingAddr(false);
    }
  }

  async function handleSetDefaultAddress(addr: ConsumerAddressDTO) {
    if (pendingAddrId) return;
    setFeedback(null);
    setPendingAddrId(addr.id);
    try {
      const res = await fetch(`/api/consumer/addresses/${addr.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: addr.label,
          recipientName: addr.recipientName,
          recipientPhone: addr.recipientPhone,
          fullAddress: addr.fullAddress,
          latitude: addr.latitude,
          longitude: addr.longitude,
          notes: addr.notes,
          isDefault: true,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback({
          type: "success",
          text: `Alamat "${addr.label}" dijadikan alamat utama.`,
        });
        await loadAccount();
      } else {
        setFeedback({
          type: "error",
          text: json.message ?? "Gagal mengubah alamat utama.",
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setPendingAddrId(null);
    }
  }

  async function handleDeleteAddress(addr: ConsumerAddressDTO) {
    if (pendingAddrId) return;
    setFeedback(null);
    setPendingAddrId(addr.id);
    try {
      const res = await fetch(`/api/consumer/addresses/${addr.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setConfirmDeleteId(null);
        setFeedback({ type: "success", text: json.message });
        await loadAccount();
      } else {
        setFeedback({
          type: "error",
          text: json.message ?? "Gagal menghapus alamat.",
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setPendingAddrId(null);
    }
  }

  if (loading) {
    return (
      <CustomerAppShell activeTab="account" initialConsumer={null}>
        <div className="mx-auto max-w-4xl space-y-4 px-4 py-8">
          <div className="skeleton-bar h-32 rounded-2xl" />
          <div className="skeleton-bar h-64 rounded-2xl" />
        </div>
      </CustomerAppShell>
    );
  }

  if (fetchError) {
    return (
      <CustomerAppShell activeTab="account" initialConsumer={consumer}>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-lg px-4 py-12"
        >
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-white p-7 text-center shadow-sm"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-4 text-xl font-extrabold text-ink">
              Gagal Memuat Akun
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">{fetchError}</p>
            <button
              type="button"
              onClick={loadAccount}
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-pine px-5 text-xs font-extrabold text-white hover:bg-pine-deep"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Coba Lagi</span>
            </button>
          </div>
        </main>
      </CustomerAppShell>
    );
  }

  if (!consumer) {
    return (
      <CustomerAppShell activeTab="account" initialConsumer={null}>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-lg px-4 py-12"
        >
          <div className="rounded-2xl border border-canvas-border bg-white p-7 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-pine text-white">
              <User className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-4 text-xl font-extrabold text-ink">
              Masuk ke Akun Pembeli
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">
              Kelola Buku Alamat kirim, lihat status pesanan Anda, dan pesan
              ulang kebutuhan pokok dalam 1 klik.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              <Link
                href="/shop/login?redirect=/shop/account"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover"
              >
                Masuk Akun Pembeli
              </Link>
              <Link
                href="/shop/register?redirect=/shop/account"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-canvas-border bg-white px-5 text-xs font-bold text-ink hover:border-pine hover:bg-surface-muted"
              >
                Daftar Baru
              </Link>
            </div>
          </div>
        </main>
      </CustomerAppShell>
    );
  }

  return (
    <CustomerAppShell activeTab="account" initialConsumer={consumer}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-4xl space-y-5 px-3 py-5 sm:px-6 sm:py-7"
      >
        {/* Kartu Ringkasan Deep Pine */}
        <section className="rounded-2xl bg-pine p-5 text-white shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="font-mono text-xs font-bold text-[#f3b699]">
                AKUN PELANGGAN AKTIF
              </div>
              <h1 className="font-display mt-1 text-2xl font-extrabold text-white">
                {consumer.fullName}
              </h1>
              <p className="mt-0.5 font-mono text-xs text-[#d8ede4]">
                WhatsApp: {consumer.phone}
                {consumer.email ? ` · ${consumer.email}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/shop/orders"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover focus-visible:outline-white"
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                <span>Pesanan ({consumer.activeOrdersCount} aktif)</span>
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
              </button>
            </div>
          </div>
        </section>

        <ConsumerLoyaltyAndFavoritesSection />

        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-pine-tint text-pine"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setFeedback(null)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Profil Akun */}
        <section className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs sm:p-6">
          <h2 className="font-display text-base font-extrabold text-ink">
            Data Diri Pemesan
          </h2>
          <form
            onSubmit={handleSaveProfile}
            className="mt-4 grid gap-4 sm:grid-cols-3 sm:items-end"
          >
            <div>
              <label
                htmlFor="acc-name"
                className="mb-1 block text-xs font-bold text-ink-muted"
              >
                Nama Lengkap / Warung *
              </label>
              <input
                id="acc-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] px-3.5 text-sm text-ink focus:border-pine focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="acc-email"
                className="mb-1 block text-xs font-bold text-ink-muted"
              >
                Email (Opsional)
              </label>
              <input
                id="acc-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@contoh.id"
                className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] px-3.5 text-sm text-ink focus:border-pine focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="min-h-11 rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-deep disabled:opacity-50"
            >
              {savingProfile ? "Menyimpan..." : "Simpan Profil"}
            </button>
          </form>
        </section>

        {/* Keamanan & Ubah Kata Sandi */}
        <section className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-pine" aria-hidden="true" />
            <h2 className="font-display text-base font-extrabold text-ink">
              Keamanan Akun
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            Perbarui kata sandi akun pembeli Anda secara berkala.
          </p>

          <form
            onSubmit={handleChangePassword}
            className="mt-4 grid gap-3 sm:grid-cols-4 sm:items-end"
          >
            <div>
              <label
                htmlFor="acc-current-pw"
                className="mb-1 block text-xs font-bold text-ink-muted"
              >
                Kata Sandi Saat Ini *
              </label>
              <div className="relative">
                <input
                  id="acc-current-pw"
                  type={showCurrentPw ? "text" : "password"}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] pr-11 pl-3 text-sm text-ink focus:border-pine focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw((prev) => !prev)}
                  aria-label={
                    showCurrentPw
                      ? "Sembunyikan kata sandi saat ini"
                      : "Tampilkan kata sandi saat ini"
                  }
                  className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-ink-muted hover:text-ink"
                >
                  {showCurrentPw ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="acc-new-pw"
                className="mb-1 block text-xs font-bold text-ink-muted"
              >
                Kata Sandi Baru *
              </label>
              <div className="relative">
                <input
                  id="acc-new-pw"
                  type={showNewPw ? "text" : "password"}
                  required
                  minLength={6}
                  maxLength={100}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min. 6 karakter"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] pr-11 pl-3 text-sm text-ink focus:border-pine focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((prev) => !prev)}
                  aria-label={
                    showNewPw
                      ? "Sembunyikan kata sandi baru"
                      : "Tampilkan kata sandi baru"
                  }
                  className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-ink-muted hover:text-ink"
                >
                  {showNewPw ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="acc-confirm-pw"
                className="mb-1 block text-xs font-bold text-ink-muted"
              >
                Ulangi Sandi Baru *
              </label>
              <input
                id="acc-confirm-pw"
                type={showNewPw ? "text" : "password"}
                required
                minLength={6}
                maxLength={100}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-canvas-border bg-[#faf7f2] px-3 text-sm text-ink focus:border-pine focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="min-h-11 rounded-xl border border-pine bg-white px-4 text-xs font-extrabold text-pine transition hover:bg-pine-tint disabled:opacity-50"
            >
              {savingPassword ? "Memperbarui..." : "Ubah Kata Sandi"}
            </button>
          </form>
        </section>

        {/* Buku Alamat Pengiriman */}
        <section className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold text-ink">
                Buku Alamat Pengiriman ({consumer.addresses.length})
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Alamat utama otomatis terisi saat Anda memesan di etalase toko.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateAddressModal}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Alamat</span>
            </button>
          </div>

          {consumer.addresses.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-canvas-border bg-[#faf7f2] p-6 text-center text-xs text-ink-muted">
              Belum ada alamat tersimpan. Tambahkan alamat rumah atau warung
              Anda agar checkout lebih cepat.
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {consumer.addresses.map((addr) => (
                <article
                  key={addr.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    addr.isDefault
                      ? "border-pine bg-pine-tint/40"
                      : "border-canvas-border bg-[#faf7f2]/50"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <MapPin
                          className="h-4 w-4 text-copper"
                          aria-hidden="true"
                        />
                        <span className="text-xs font-extrabold text-ink">
                          {addr.label}
                        </span>
                      </div>
                      {addr.isDefault && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-pine px-2 py-0.5 text-[10px] font-extrabold text-white">
                          <Star className="h-3 w-3" aria-hidden="true" />
                          Utama
                        </span>
                      )}
                    </div>

                    <div className="mt-2 text-xs font-bold text-ink">
                      {addr.recipientName} ({addr.recipientPhone})
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {addr.fullAddress}
                    </p>
                    {addr.latitude && addr.longitude && (
                      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        Pin GPS Tersimpan
                      </span>
                    )}
                    {addr.notes && (
                      <p className="mt-1 text-[11px] font-semibold text-pine">
                        Patokan: {addr.notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-dashed border-[#cfc5b0] pt-3">
                    {!addr.isDefault && (
                      <button
                        type="button"
                        disabled={pendingAddrId === addr.id}
                        onClick={() => handleSetDefaultAddress(addr)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-pine bg-white px-3 text-[11px] font-extrabold text-pine hover:bg-pine-tint disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Jadikan Utama</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pendingAddrId === addr.id}
                      onClick={() => openEditAddressModal(addr)}
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-canvas-border bg-white px-3 text-[11px] font-bold text-ink hover:border-pine disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    {confirmDeleteId === addr.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={pendingAddrId === addr.id}
                          onClick={() => handleDeleteAddress(addr)}
                          className="inline-flex min-h-11 items-center rounded-lg bg-red-600 px-3 text-[11px] font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {pendingAddrId === addr.id
                            ? "Menghapus..."
                            : "Yakin Hapus?"}
                        </button>
                        <button
                          type="button"
                          disabled={pendingAddrId === addr.id}
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex min-h-11 items-center rounded-lg border border-canvas-border bg-white px-3 text-[11px] font-bold text-ink hover:bg-surface-muted"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={pendingAddrId === addr.id}
                        onClick={() => setConfirmDeleteId(addr.id)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-[11px] font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Modal Tambah / Edit Alamat */}
      {showAddrModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="addr-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddrModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161b18]/65 p-4"
        >
          <div className="ledger-enter max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-canvas-border bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-pine px-5 py-4 text-white">
              <h2
                id="addr-modal-title"
                className="font-display text-base font-extrabold"
              >
                {editingAddress ? "Ubah Alamat" : "Tambah Alamat Pengiriman"}
              </h2>
              <button
                type="button"
                aria-label="Tutup modal alamat"
                onClick={() => setShowAddrModal(false)}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveAddress} className="space-y-4 p-5">
              {addrError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-700"
                >
                  {addrError}
                </div>
              )}

              <div>
                <label
                  htmlFor="addr-label-input"
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  Label Tempat *
                </label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {["Rumah", "Warung", "Toko", "Kantor"].map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setAddrLabel(lbl)}
                      className={`min-h-11 rounded-lg border px-3 text-xs font-bold ${
                        addrLabel === lbl
                          ? "border-pine bg-pine text-white"
                          : "border-canvas-border bg-white text-ink"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <input
                  id="addr-label-input"
                  type="text"
                  required
                  minLength={2}
                  value={addrLabel}
                  onChange={(e) => setAddrLabel(e.target.value)}
                  placeholder="Label alamat"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="addr-rec-name"
                    className="mb-1 block text-xs font-bold text-ink"
                  >
                    Nama Penerima *
                  </label>
                  <input
                    id="addr-rec-name"
                    type="text"
                    required
                    minLength={2}
                    value={addrRecipientName}
                    onChange={(e) => setAddrRecipientName(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                  />
                </div>
                <div>
                  <label
                    htmlFor="addr-rec-phone"
                    className="mb-1 block text-xs font-bold text-ink"
                  >
                    No. WhatsApp Penerima *
                  </label>
                  <input
                    id="addr-rec-phone"
                    type="tel"
                    required
                    minLength={8}
                    value={addrRecipientPhone}
                    onChange={(e) => setAddrRecipientPhone(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="addr-full"
                  className="mb-1 block text-xs font-bold text-ink"
                >
                  Alamat Lengkap *
                </label>
                <textarea
                  id="addr-full"
                  rows={2}
                  required
                  minLength={6}
                  value={addrFullAddress}
                  onChange={(e) => setAddrFullAddress(e.target.value)}
                  placeholder="Jalan, nomor rumah/warung, RT/RW, kelurahan"
                  className="w-full rounded-xl border border-canvas-border bg-white px-3.5 py-2 text-sm text-ink focus:border-pine"
                />
              </div>

              <LocationPinPicker
                latitude={addrLatitude}
                longitude={addrLongitude}
                onChange={({ latitude, longitude }) => {
                  setAddrLatitude(latitude);
                  setAddrLongitude(longitude);
                }}
                label="Pin Lokasi GPS Pengiriman (Opsional)"
                helperText="Membantu kurir toko menemukan lokasi Anda lebih akurat dan menghitung ongkir berbasis jarak secara otomatis."
                compact
              />

              <div>
                <label
                  htmlFor="addr-notes"
                  className="mb-1 block text-xs font-bold text-ink"
                >
                  Patokan (Opsional)
                </label>
                <input
                  id="addr-notes"
                  type="text"
                  value={addrNotes}
                  onChange={(e) => setAddrNotes(e.target.value)}
                  placeholder="Misal: Sebelah masjid / cat biru"
                  className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3.5 text-sm text-ink focus:border-pine"
                />
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={addrIsDefault}
                  onChange={(e) => setAddrIsDefault(e.target.checked)}
                  className="h-4 w-4 rounded border-canvas-border accent-pine"
                />
                <span>Jadikan sebagai alamat utama</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddrModal(false)}
                  className="min-h-11 rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="min-h-11 rounded-xl bg-copper px-5 text-xs font-extrabold text-white hover:bg-copper-hover disabled:opacity-50"
                >
                  {savingAddr ? "Menyimpan..." : "Simpan Alamat"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </CustomerAppShell>
  );
}
