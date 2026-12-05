"use client";

import Decimal from "decimal.js";
import {
  AlertTriangle,
  CheckCircle2,
  History,
  MapPin,
  MessageCircle,
  Pencil,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { VerifiedAuthContext } from "@/types/auth";
import type { CustomerDetailDTO, CustomerDTO } from "@/types/customer";

function formatRupiah(value: string | number | Decimal): string {
  const num = Number(value.toString());
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

function buildWhatsappHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("0")) {
    return `https://wa.me/62${digits.slice(1)}`;
  }
  return `https://wa.me/${digits}`;
}

export default function CustomersPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [customers, setCustomers] = useState<CustomerDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // State Modal Tambah / Edit Pelanggan
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerDTO | null>(
    null,
  );
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [phoneWhatsapp, setPhoneWhatsapp] = useState("");
  const [address, setAddress] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // State Modal Riwayat Belanja Pelanggan
  const [historyDetail, setHistoryDetail] = useState<CustomerDetailDTO | null>(
    null,
  );
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const loadData = useCallback(
    async (keyword = "", withInactive = false) => {
      setLoading(true);
      setLoadError(null);
      try {
        const qs = new URLSearchParams();
        if (keyword.trim()) qs.set("search", keyword.trim());
        if (withInactive) qs.set("includeInactive", "true");
        const queryString = qs.toString() ? `?${qs.toString()}` : "";

        const [meRes, custRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch(`/api/customers${queryString}`, { cache: "no-store" }),
        ]);

        if (
          meRes.status === 401 ||
          meRes.status === 403 ||
          custRes.status === 401 ||
          custRes.status === 403
        ) {
          router.push("/login");
          return;
        }

        const meJson = await meRes.json().catch(() => null);
        if (!meRes.ok || !meJson?.success) {
          setLoadError(
            meJson?.message ??
              `Gagal memuat sesi pengguna (HTTP ${meRes.status}). Silakan coba muat ulang.`,
          );
          return;
        }
        setAuth(meJson.data);

        const custJson = await custRes.json().catch(() => null);
        if (!custRes.ok || !custJson?.success) {
          setLoadError(
            custJson?.message ??
              `Gagal memuat daftar pelanggan (HTTP ${custRes.status}).`,
          );
          return;
        }

        setCustomers(custJson.data ?? []);
      } catch {
        setLoadError(
          "Gagal terhubung ke server. Periksa koneksi internet lalu coba muat ulang.",
        );
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    loadData("", includeInactive);
  }, [includeInactive, loadData]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let withWhatsapp = 0;
    let totalMemberSpent = new Decimal(0);

    for (const c of customers) {
      if (c.isActive) activeCount++;
      if (c.phoneWhatsapp) withWhatsapp++;
      totalMemberSpent = totalMemberSpent.plus(new Decimal(c.totalSpent));
    }

    return {
      activeCount,
      withWhatsapp,
      totalMemberSpent,
    };
  }, [customers]);

  const canManage =
    auth?.role === "OWNER" || auth?.role === "ADMIN" || auth?.role === "CASHIER";

  function openCreateModal() {
    setEditingCustomer(null);
    setCode("");
    setName("");
    setPhoneWhatsapp("");
    setAddress("");
    setIsActive(true);
    setFormError(null);
    setShowFormModal(true);
  }

  function openEditModal(customer: CustomerDTO) {
    setEditingCustomer(customer);
    setCode(customer.code);
    setName(customer.name);
    setPhoneWhatsapp(customer.phoneWhatsapp ?? "");
    setAddress(customer.address ?? "");
    setIsActive(customer.isActive);
    setFormError(null);
    setShowFormModal(true);
  }

  async function openHistoryModal(customerId: string) {
    setShowHistoryModal(true);
    setHistoryDetail(null);
    setLoadingHistory(true);
    try {
      const res = await fetch(`/api/customers/${customerId}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setHistoryDetail(json.data);
      }
    } catch {
      setHistoryDetail(null);
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleSaveCustomer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    try {
      const isEdit = Boolean(editingCustomer);
      const endpoint = isEdit
        ? `/api/customers/${editingCustomer!.id}`
        : "/api/customers";
      const method = isEdit ? "PATCH" : "POST";

      const payload = isEdit
        ? {
            code: code.trim(),
            name: name.trim(),
            phoneWhatsapp: phoneWhatsapp.trim() || null,
            address: address.trim() || null,
            isActive,
          }
        : {
            ...(code.trim() ? { code: code.trim() } : {}),
            name: name.trim(),
            phoneWhatsapp: phoneWhatsapp.trim() || null,
            address: address.trim() || null,
          };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        const firstIssue = json.issues?.[0]?.message;
        setFormError(
          firstIssue ?? json.message ?? "Gagal menyimpan data pelanggan.",
        );
        return;
      }

      setShowFormModal(false);
      setFeedback({ type: "success", text: json.message });
      await loadData(search, includeInactive);
    } catch {
      setFormError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    loadData(search, includeInactive);
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat data pelanggan dan member..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-ink">
                Gagal Memuat Data Pelanggan
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {loadError ??
                  "Data pelanggan tidak dapat dimuat. Silakan coba muat ulang."}
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void loadData(search, includeInactive)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-deep"
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Coba Muat Ulang
            </button>
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center rounded-xl border border-canvas-border bg-white px-4 text-xs font-bold text-ink transition hover:bg-surface-muted"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6"
      >
        {/* Header Halaman Editorial */}
        <section className="ledger-divider flex flex-col gap-3.5 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="font-mono text-xs font-bold text-copper-ink">
              DIREKTORI MEMBER · {auth.tenant.name}
            </div>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Data Pelanggan &amp; Member
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
              Kelola pelanggan warung, agen, kontak WhatsApp, dan pantau
              akumulasi belanja di kasir POS.
            </p>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] sm:w-auto"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Tambah Pelanggan
            </button>
          )}
        </section>

        {/* Statistik Ringkas (Akumulasi Belanja sebagai Panel Fokus Deep Pine) */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
          <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink-muted">
                Pelanggan Aktif
              </span>
              <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-pine sm:flex">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
            <div className="font-display mt-2 text-2xl font-extrabold tabular-nums text-ink sm:mt-3 sm:text-3xl">
              {stats.activeCount}
            </div>
            <p className="mt-1 truncate text-[11px] text-ink-muted sm:text-xs">
              Terdaftar pada {auth.tenant.name}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-canvas-border bg-white p-3.5 shadow-2xs sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink-muted">
                Kontak WhatsApp
              </span>
              <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pine-tint text-pine sm:flex">
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
            <div className="font-display mt-2 text-2xl font-extrabold tabular-nums text-ink sm:mt-3 sm:text-3xl">
              {stats.withWhatsapp}
            </div>
            <p className="mt-1 text-[11px] text-ink-muted sm:text-xs">
              Memiliki nomor WhatsApp aktif
            </p>
          </div>

          <div className="ledger-enter col-span-2 min-w-0 rounded-2xl bg-pine p-4 text-white shadow-sm sm:col-span-1 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#d8ede4]">
                Akumulasi Belanja Member
              </span>
              <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-copper text-white sm:flex">
                <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
            <div className="font-display mt-2 truncate text-xl font-extrabold tabular-nums text-white sm:mt-3 sm:text-2xl">
              {formatRupiah(stats.totalMemberSpent)}
            </div>
            <p className="mt-1 text-[11px] text-[#a9d5c4] sm:text-xs">
              Total transaksi selesai dari daftar pelanggan
            </p>
          </div>
        </section>

        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadData(search, includeInactive)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-extrabold text-red-800 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Coba Lagi
            </button>
          </div>
        )}

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi"
              className="rounded p-1 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Toolbar Pencarian & Filter */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-1 flex-wrap items-center gap-2"
            >
              <div className="relative w-full min-w-0 sm:min-w-60 sm:flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  aria-label="Cari pelanggan"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama pelanggan, kode, nomor WA, atau alamat..."
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-surface-muted/60 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:bg-white focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>
              <button
                type="submit"
                className="min-h-11 flex-1 rounded-xl bg-emerald-900 px-5 text-xs font-bold text-white transition hover:bg-emerald-800 sm:flex-none"
              >
                Cari
              </button>
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    loadData("", includeInactive);
                  }}
                  className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:flex-none"
                >
                  Reset
                </button>
              )}
            </form>

            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              Tampilkan nonaktif
            </label>
          </div>

          {/* Daftar Pelanggan: Kartu Responsif (HP/Tablet) & Tabel (Desktop) */}
          <div className="mt-4">
            {loading ? (
              <div className="py-12 text-center text-sm text-slate-600">
                Memuat daftar pelanggan...
              </div>
            ) : loadError && customers.length === 0 ? null : customers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-14 text-center">
                <Users className="mx-auto h-10 w-10 text-slate-500" />
                <div className="mt-3 text-sm font-extrabold text-slate-800">
                  Belum Ada Data Pelanggan
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Tambahkan pelanggan warung, agen, atau pembeli tetap agar
                  riwayat belanjanya tercatat rapi di kasir POS.
                </p>
                {canManage && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <UserPlus className="h-4 w-4" />
                    Tambah Pelanggan Pertama
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mode HP & Tablet (< lg): Kartu Pelanggan */}
                <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                  {customers.map((customer) => {
                    const waHref = customer.phoneWhatsapp
                      ? buildWhatsappHref(customer.phoneWhatsapp)
                      : null;
                    return (
                      <article
                        key={customer.id}
                        className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h2 className="truncate text-sm font-extrabold text-slate-900">
                                {customer.name}
                              </h2>
                              <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-600">
                                {customer.code}
                              </div>
                            </div>
                            <span
                              className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                customer.isActive
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {customer.isActive ? "Aktif" : "Nonaktif"}
                            </span>
                          </div>

                          <div className="space-y-1 text-xs text-slate-700">
                            {customer.phoneWhatsapp ? (
                              <div className="flex items-center gap-1.5">
                                <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                                {waHref ? (
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-bold text-emerald-800 underline decoration-emerald-700/40 underline-offset-2"
                                  >
                                    {customer.phoneWhatsapp}
                                  </a>
                                ) : (
                                  <span className="font-semibold">
                                    {customer.phoneWhatsapp}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500">
                                Belum ada nomor WhatsApp
                              </div>
                            )}

                            {customer.address && (
                              <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
                                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                                <span className="line-clamp-2">
                                  {customer.address}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
                            <div>
                              <div className="text-[10px] font-bold uppercase text-slate-600">
                                Transaksi
                              </div>
                              <div className="mt-0.5 font-extrabold tabular-nums text-slate-900">
                                {customer.totalTransactions}x
                              </div>
                              {customer.lastPurchaseAtJakarta && (
                                <div className="mt-0.5 truncate text-[10px] text-slate-600">
                                  {customer.lastPurchaseAtJakarta}
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="text-[10px] font-bold uppercase text-slate-600">
                                Total Belanja
                              </div>
                              <div className="mt-0.5 font-extrabold tabular-nums text-emerald-800">
                                {formatRupiah(customer.totalSpent)}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => openHistoryModal(customer.id)}
                            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 ${
                              !canManage ? "col-span-2" : ""
                            }`}
                          >
                            <History className="h-3.5 w-3.5" />
                            Riwayat
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openEditModal(customer)}
                              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white transition hover:bg-emerald-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Mode Desktop (lg+): Tabel Penuh */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full min-w-185 border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-canvas-border bg-surface-muted text-xs font-bold text-ink">
                        <th className="px-3 py-3">Pelanggan</th>
                        <th className="px-3 py-3">Kontak &amp; Alamat</th>
                        <th className="px-3 py-3 text-right">Transaksi</th>
                        <th className="px-3 py-3 text-right">Total Belanja</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customers.map((customer) => {
                        const waHref = customer.phoneWhatsapp
                          ? buildWhatsappHref(customer.phoneWhatsapp)
                          : null;
                        return (
                          <tr
                            key={customer.id}
                            className="transition hover:bg-slate-50/80"
                          >
                            <td className="px-3 py-3.5 align-top">
                              <div className="font-extrabold text-slate-900">
                                {customer.name}
                              </div>
                              <div className="mt-0.5 font-mono text-xs font-semibold text-slate-600">
                                {customer.code}
                              </div>
                            </td>

                            <td className="px-3 py-3.5 align-top text-xs text-slate-600">
                              {customer.phoneWhatsapp ? (
                                <div className="flex items-center gap-1.5">
                                  <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                                  {waHref ? (
                                    <a
                                      href={waHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-bold text-emerald-800 hover:underline"
                                    >
                                      {customer.phoneWhatsapp}
                                    </a>
                                  ) : (
                                    <span className="font-semibold">
                                      {customer.phoneWhatsapp}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-500">
                                  Belum ada WhatsApp
                                </span>
                              )}
                              {customer.address && (
                                <div className="mt-1 flex items-start gap-1.5 text-slate-600">
                                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                                  <span className="line-clamp-2 max-w-xs">
                                    {customer.address}
                                  </span>
                                </div>
                              )}
                            </td>

                            <td className="px-3 py-3.5 text-right align-top">
                              <div className="font-extrabold tabular-nums text-slate-900">
                                {customer.totalTransactions}x
                              </div>
                              {customer.lastPurchaseAtJakarta && (
                                <div className="mt-0.5 text-[10px] text-slate-600">
                                  Terakhir: {customer.lastPurchaseAtJakarta}
                                </div>
                              )}
                            </td>

                            <td className="px-3 py-3.5 text-right align-top font-extrabold tabular-nums text-emerald-800">
                              {formatRupiah(customer.totalSpent)}
                            </td>

                            <td className="px-3 py-3.5 align-top">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                  customer.isActive
                                    ? "bg-emerald-100 text-emerald-900"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {customer.isActive ? "Aktif" : "Nonaktif"}
                              </span>
                            </td>

                            <td className="px-3 py-3.5 text-right align-top">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openHistoryModal(customer.id)}
                                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900"
                                >
                                  <History className="h-3.5 w-3.5" />
                                  Riwayat
                                </button>
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(customer)}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Edit
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      </main>

      {/* MODAL TAMBAH / EDIT PELANGGAN */}
      {showFormModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-form-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
              <h2
                id="customer-form-title"
                className="text-base font-extrabold text-slate-900"
              >
                {editingCustomer
                  ? "Edit Data Pelanggan"
                  : "Tambah Pelanggan Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                aria-label="Tutup modal pelanggan"
                className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveCustomer}
              className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6"
            >
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800"
                >
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="customer-code"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Kode Pelanggan{" "}
                  {!editingCustomer && (
                    <span className="font-normal text-slate-500">
                      (opsional, otomatis CUST-0001 jika kosong)
                    </span>
                  )}
                </label>
                <input
                  id="customer-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  required={Boolean(editingCustomer)}
                  placeholder="Contoh: CUST-0001 atau WRG-BUDI"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label
                  htmlFor="customer-name"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Nama Pelanggan / Nama Warung *
                </label>
                <input
                  id="customer-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                  placeholder="Contoh: Warung Bu Siti / Pak Hendra"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label
                  htmlFor="customer-wa"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Nomor WhatsApp (opsional)
                </label>
                <input
                  id="customer-wa"
                  type="text"
                  value={phoneWhatsapp}
                  onChange={(e) => setPhoneWhatsapp(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label
                  htmlFor="customer-address"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Alamat (opsional)
                </label>
                <textarea
                  id="customer-address"
                  rows={3}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Alamat pengiriman atau lokasi warung pelanggan..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              {editingCustomer && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-surface-muted px-3.5 py-3 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  Pelanggan aktif (muncul di pilihan kasir POS)
                </label>
              )}

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-11 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving
                    ? "Menyimpan..."
                    : editingCustomer
                      ? "Simpan Perubahan"
                      : "Tambah Pelanggan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RIWAYAT BELANJA PELANGGAN */}
      {showHistoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-history-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
        >
          <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
                  <Receipt className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="customer-history-title"
                    className="text-base font-extrabold text-slate-900"
                  >
                    Riwayat Belanja Pelanggan
                  </h2>
                  {historyDetail && (
                    <p className="truncate text-xs text-slate-600">
                      [{historyDetail.code}]{" "}
                      <strong>{historyDetail.name}</strong>
                      {historyDetail.phoneWhatsapp
                        ? ` • WA: ${historyDetail.phoneWhatsapp}`
                        : ""}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                aria-label="Tutup riwayat belanja"
                className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingHistory ? (
              <div className="py-16 text-center text-sm text-slate-600">
                Memuat riwayat belanja...
              </div>
            ) : !historyDetail ? (
              <div className="py-16 text-center text-sm text-red-700">
                Gagal memuat detail pelanggan.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5 border-b border-slate-200 bg-surface-muted px-4 py-3.5 sm:gap-3 sm:px-6 sm:py-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[11px] font-bold uppercase text-slate-600">
                      Total Transaksi
                    </div>
                    <div className="mt-1 text-base font-extrabold tabular-nums text-slate-900 sm:text-lg">
                      {historyDetail.totalTransactions} transaksi
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[11px] font-bold uppercase text-slate-600">
                      Akumulasi Belanja
                    </div>
                    <div className="mt-1 truncate text-base font-extrabold tabular-nums text-emerald-800 sm:text-lg">
                      {formatRupiah(historyDetail.totalSpent)}
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
                  {historyDetail.recentSales.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-xs font-semibold text-slate-600">
                      Pelanggan ini belum memiliki riwayat transaksi di kasir
                      POS.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {historyDetail.recentSales.map((sale) => (
                        <div
                          key={sale.id}
                          className={`flex flex-col gap-2 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                            sale.status === "VOIDED"
                              ? "border-red-200 bg-red-50/40"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold text-slate-900">
                                {sale.receiptNumber}
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                  sale.status === "VOIDED"
                                    ? "bg-red-100 text-red-800"
                                    : sale.status === "PARTIAL_RETURN"
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-emerald-100 text-emerald-900"
                                }`}
                              >
                                {sale.status}
                              </span>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                [{sale.storeCode}] {sale.storeName}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600">
                              {sale.soldAtJakarta} • Kasir:{" "}
                              <strong>{sale.cashierName}</strong> •{" "}
                              {sale.itemCount} item •{" "}
                              {sale.paymentMethods.join(" + ")}
                            </div>
                          </div>

                          <div
                            className={`shrink-0 text-sm font-extrabold tabular-nums ${
                              sale.status === "VOIDED"
                                ? "text-slate-500 line-through"
                                : "text-emerald-800"
                            }`}
                          >
                            {formatRupiah(sale.grandTotal)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
