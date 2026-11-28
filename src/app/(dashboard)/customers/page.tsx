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
  Search,
  ShoppingBag,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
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
      try {
        const qs = new URLSearchParams();
        if (keyword.trim()) qs.set("search", keyword.trim());
        if (withInactive) qs.set("includeInactive", "true");
        const queryString = qs.toString() ? `?${qs.toString()}` : "";

        const [meRes, custRes] = await Promise.all([
          fetch("/api/auth/me"),
          fetch(`/api/customers${queryString}`),
        ]);

        if (!meRes.ok) {
          router.push("/login");
          return;
        }

        const meJson = await meRes.json();
        const custJson = await custRes.json();

        setAuth(meJson.data);
        setCustomers(custJson.data ?? []);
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
      const res = await fetch(`/api/customers/${customerId}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setHistoryDetail(json.data);
      }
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
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
        Memuat data pelanggan...
      </div>
    );
  }

  if (!auth) return null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <WorkspaceHeader auth={auth} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {/* Header Halaman */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Data Pelanggan &amp; Member
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                Kelola direktori pelanggan tetap, kontak WhatsApp, dan pantau
                riwayat belanja di <strong>{auth.tenant.name}</strong>.
              </p>
            </div>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <UserPlus className="h-4 w-4" />
              Tambah Pelanggan
            </button>
          )}
        </section>

        {/* Statistik Ringkas */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Pelanggan Aktif
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-extrabold text-slate-900">
              {stats.activeCount}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Terdaftar pada {auth.tenant.name}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Kontak WhatsApp
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <MessageCircle className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-extrabold text-slate-900">
              {stats.withWhatsapp}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Pelanggan memiliki nomor WhatsApp aktif
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Akumulasi Belanja Member
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <ShoppingBag className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-emerald-700">
              {formatRupiah(stats.totalMemberSpent)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Total transaksi selesai dari daftar pelanggan
            </p>
          </div>
        </section>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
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
              className="rounded p-0.5 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Toolbar Pencarian & Filter */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-1 flex-wrap items-center gap-2"
            >
              <div className="relative min-w-60 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama pelanggan, kode, nomor WA, atau alamat..."
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pr-4 pl-10 text-sm text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-slate-900 px-5 text-xs font-bold text-white transition hover:bg-slate-800"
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
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
            </form>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
              Tampilkan nonaktif
            </label>
          </div>

          {/* Daftar Pelanggan */}
          <div className="mt-4">
            {loading ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Memuat daftar pelanggan...
              </div>
            ) : customers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 py-14 text-center">
                <Users className="mx-auto h-10 w-10 text-slate-300" />
                <div className="mt-3 text-sm font-extrabold text-slate-800">
                  Belum Ada Data Pelanggan
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Tambahkan pelanggan warung, agen, atau pembeli tetap agar
                  riwayat belanjanya tercatat rapi di kasir POS.
                </p>
                {canManage && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <UserPlus className="h-4 w-4" />
                    Tambah Pelanggan Pertama
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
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
                            <div className="mt-0.5 font-mono text-xs font-semibold text-slate-500">
                              {customer.code}
                            </div>
                          </td>

                          <td className="px-3 py-3.5 align-top text-xs text-slate-600">
                            {customer.phoneWhatsapp ? (
                              <div className="flex items-center gap-1.5">
                                <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                {waHref ? (
                                  <a
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-bold text-emerald-700 hover:underline"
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
                              <span className="text-slate-400">
                                Belum ada WhatsApp
                              </span>
                            )}
                            {customer.address && (
                              <div className="mt-1 flex items-start gap-1.5 text-slate-500">
                                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="line-clamp-2 max-w-xs">
                                  {customer.address}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3.5 text-right align-top">
                            <div className="font-extrabold text-slate-900">
                              {customer.totalTransactions}x
                            </div>
                            {customer.lastPurchaseAtJakarta && (
                              <div className="mt-0.5 text-[10px] text-slate-500">
                                Terakhir: {customer.lastPurchaseAtJakarta}
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3.5 text-right align-top font-extrabold text-emerald-700">
                            {formatRupiah(customer.totalSpent)}
                          </td>

                          <td className="px-3 py-3.5 align-top">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                customer.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-200 text-slate-600"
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
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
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
            )}
          </div>
        </section>
      </main>

      {/* MODAL TAMBAH / EDIT PELANGGAN */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-extrabold text-slate-900">
                {editingCustomer ? "Edit Data Pelanggan" : "Tambah Pelanggan Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-4 p-6">
              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Kode Pelanggan{" "}
                  {!editingCustomer && (
                    <span className="font-normal text-slate-400">
                      (opsional, otomatis CUST-0001 jika kosong)
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  required={Boolean(editingCustomer)}
                  placeholder="Contoh: CUST-0001 atau WRG-BUDI"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Nama Pelanggan / Nama Warung *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                  placeholder="Contoh: Warung Bu Siti / Pak Hendra"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Nomor WhatsApp (opsional)
                </label>
                <input
                  type="text"
                  value={phoneWhatsapp}
                  onChange={(e) => setPhoneWhatsapp(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Alamat (opsional)
                </label>
                <textarea
                  rows={3}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Alamat pengiriman atau lokasi warung pelanggan..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {editingCustomer && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                  Pelanggan aktif (muncul di pilihan kasir POS)
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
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
                  className="min-h-11 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Receipt className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Riwayat Belanja Pelanggan
                  </h2>
                  {historyDetail && (
                    <p className="text-xs text-slate-500">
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
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingHistory ? (
              <div className="py-16 text-center text-sm text-slate-500">
                Memuat riwayat belanja...
              </div>
            ) : !historyDetail ? (
              <div className="py-16 text-center text-sm text-red-600">
                Gagal memuat detail pelanggan.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[11px] font-bold uppercase text-slate-500">
                      Total Transaksi Selesai
                    </div>
                    <div className="mt-1 text-lg font-extrabold text-slate-900">
                      {historyDetail.totalTransactions} transaksi
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="text-[11px] font-bold uppercase text-slate-500">
                      Akumulasi Nilai Belanja
                    </div>
                    <div className="mt-1 text-lg font-extrabold text-emerald-700">
                      {formatRupiah(historyDetail.totalSpent)}
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-6 py-4">
                  {historyDetail.recentSales.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-xs font-semibold text-slate-500">
                      Pelanggan ini belum memiliki riwayat transaksi di kasir
                      POS.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {historyDetail.recentSales.map((sale) => (
                        <div
                          key={sale.id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                            sale.status === "VOIDED"
                              ? "border-red-200 bg-red-50/40"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-extrabold text-slate-900">
                                {sale.receiptNumber}
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                  sale.status === "VOIDED"
                                    ? "bg-red-100 text-red-700"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {sale.status}
                              </span>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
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
                            className={`text-sm font-extrabold ${
                              sale.status === "VOIDED"
                                ? "text-slate-400 line-through"
                                : "text-emerald-700"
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
    </div>
  );
}
