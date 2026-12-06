"use client";

import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  FileText,
  Lock,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Truck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { VerifiedAuthContext } from "@/types/auth";
import type { SupplierDTO } from "@/types/procurement";

type StatusFilter = "ACTIVE" | "ARCHIVED" | "ALL";

export default function SuppliersPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ACTIVE");
  const [search, setSearch] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Modal tambah / ubah pemasok
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierDTO | null>(null);
  const [saving, setSaving] = useState(false);
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formContact, setFormContact] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formAddress, setFormAddress] = useState("");
  const [formNotes, setFormNotes] = useState("");

  const fetchSuppliers = useCallback(
    async (nextStatus: StatusFilter, nextSearch: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ status: nextStatus });
        if (nextSearch.trim()) qs.set("search", nextSearch.trim());

        const res = await fetch(`/api/suppliers?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.push("/login?reason=expired");
          return;
        }
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setError(json?.message ?? "Gagal memuat data pemasok.");
          return;
        }
        setSuppliers(json.data);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setError("Gagal terhubung ke server.");
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [router],
  );

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login?reason=expired");
        return;
      }
      const meJson = await meRes.json().catch(() => null);
      if (!meRes.ok || !meJson?.success) {
        setAuthError(meJson?.message ?? "Gagal memuat sesi pengguna.");
        setLoading(false);
        return;
      }
      const verified = meJson.data as VerifiedAuthContext;
      setAuth(verified);
      if (verified.role === "CASHIER") {
        setLoading(false);
        return;
      }
      await fetchSuppliers("ACTIVE", "");
    } catch {
      setAuthError("Gagal terhubung ke server.");
      setLoading(false);
    }
  }, [router, fetchSuppliers]);

  useEffect(() => {
    bootstrap();
    return () => abortRef.current?.abort();
  }, [bootstrap]);

  function openCreateModal() {
    setEditing(null);
    setFormCode("");
    setFormName("");
    setFormContact("");
    setFormPhone("");
    setFormEmail("");
    setFormAddress("");
    setFormNotes("");
    setError(null);
    setModalOpen(true);
  }

  function openEditModal(sup: SupplierDTO) {
    setEditing(sup);
    setFormCode(sup.code);
    setFormName(sup.name);
    setFormContact(sup.contactName ?? "");
    setFormPhone(sup.phoneWhatsapp ?? "");
    setFormEmail(sup.email ?? "");
    setFormAddress(sup.address ?? "");
    setFormNotes(sup.notes ?? "");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const payload = {
        ...(formCode.trim() ? { code: formCode.trim() } : {}),
        name: formName.trim(),
        contactName: formContact.trim() || null,
        phoneWhatsapp: formPhone.trim() || null,
        email: formEmail.trim() || null,
        address: formAddress.trim() || null,
        notes: formNotes.trim() || null,
      };

      const url = editing ? `/api/suppliers/${editing.id}` : "/api/suppliers";
      const res = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal menyimpan data pemasok.",
        );
        return;
      }

      setModalOpen(false);
      setSuccessMsg(json.message ?? "Data pemasok berhasil disimpan.");
      await fetchSuppliers(statusFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArchive(sup: SupplierDTO) {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/suppliers/${sup.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !sup.isActive }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.message ?? "Gagal mengubah status pemasok.");
        return;
      }
      setSuccessMsg(
        sup.isActive
          ? `Pemasok "${sup.name}" berhasil diarsipkan.`
          : `Pemasok "${sup.name}" berhasil diaktifkan kembali.`,
      );
      await fetchSuppliers(statusFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat daftar pemasok..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Halaman Pemasok
          </h1>
          <p className="mt-2 text-xs text-slate-600">{authError}</p>
          <button
            type="button"
            onClick={bootstrap}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  if (auth.role === "CASHIER") {
    return (
      <WorkspaceShell auth={auth}>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-2xl px-4 py-16"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-slate-900">
              Akses Pemasok Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Modul Pemasok hanya dapat diakses oleh peran Pemilik, Admin, atau
              Petugas Gudang.
            </p>
            <Link
              href="/dashboard"
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </main>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-4 sm:py-6"
      >
        {/* Header Kompak */}
        <section className="ledger-divider flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Pemasok
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Direktori pemasok dan kontak untuk pemesanan barang masuk.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Pemasok</span>
          </button>
        </section>

        {/* Filter & Pencarian */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-3 gap-1.5 sm:inline-flex">
              {(
                [
                  { id: "ACTIVE", label: "Aktif" },
                  { id: "ARCHIVED", label: "Arsip" },
                  { id: "ALL", label: "Semua" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    fetchSuppliers(tab.id, search);
                  }}
                  aria-pressed={statusFilter === tab.id}
                  className={`min-h-10 rounded-xl border px-3.5 text-xs font-bold transition ${
                    statusFilter === tab.id
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-2xs"
                      : "border-slate-200 bg-surface-muted text-slate-700 hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchSuppliers(statusFilter, search);
              }}
              className="flex flex-1 items-center gap-2 sm:max-w-md"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  aria-label="Cari pemasok"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kode, nama, kontak, atau telepon..."
                  className="min-h-10 w-full rounded-xl border border-slate-300 bg-surface-muted/60 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:bg-white focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-10 rounded-xl bg-emerald-900 px-4 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50"
              >
                Cari
              </button>
            </form>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Daftar Pemasok */}
        <section className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs">
          {loading ? (
            <div className="py-12 text-center text-xs font-semibold text-slate-600">
              Memuat daftar pemasok...
            </div>
          ) : suppliers.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <Truck className="mx-auto h-9 w-9 text-slate-400" />
              <div className="mt-2 text-sm font-extrabold text-slate-800">
                Belum Ada Data Pemasok
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Tambahkan pemasok pertama untuk mulai mencatat Purchase Order.
              </p>
            </div>
          ) : (
            <>
              {/* Kartu HP/Tablet */}
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:hidden">
                {suppliers.map((sup) => (
                  <article
                    key={sup.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5 text-xs"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] font-extrabold text-emerald-800">
                            {sup.code}
                          </span>
                          <h2 className="truncate text-sm font-extrabold text-slate-900">
                            {sup.name}
                          </h2>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                            sup.isActive
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {sup.isActive ? "Aktif" : "Arsip"}
                        </span>
                      </div>
                      {sup.contactName && (
                        <div className="text-slate-700">
                          Kontak: <strong>{sup.contactName}</strong>
                        </div>
                      )}
                      {sup.phoneWhatsapp && (
                        <div className="flex items-center gap-1.5 font-mono text-slate-700">
                          <Phone className="h-3 w-3 text-slate-500" />
                          <span>{sup.phoneWhatsapp}</span>
                        </div>
                      )}
                      {sup.address && (
                        <p className="line-clamp-2 text-[11px] text-slate-600">
                          {sup.address}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200 pt-2.5">
                      {sup.isActive && (
                        <Link
                          href={`/purchases?supplierId=${sup.id}`}
                          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-pine px-2.5 text-[11px] font-bold text-white hover:bg-pine-deep"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Buat PO
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(sup)}
                        className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(sup)}
                        className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                      >
                        {sup.isActive ? (
                          <Archive className="h-3.5 w-3.5" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        {sup.isActive ? "Arsip" : "Aktifkan"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              {/* Tabel Desktop */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-200 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-canvas-border bg-surface-muted font-bold text-ink">
                      <th className="px-4 py-3">Kode &amp; Pemasok</th>
                      <th className="px-4 py-3">Kontak &amp; Telepon</th>
                      <th className="px-4 py-3">Alamat</th>
                      <th className="px-4 py-3 text-right">Riwayat PO</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {suppliers.map((sup) => (
                      <tr key={sup.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {sup.name}
                          </div>
                          <div className="font-mono text-[11px] text-emerald-800">
                            {sup.code}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          <div>{sup.contactName ?? "-"}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {sup.phoneWhatsapp ?? "-"}
                          </div>
                        </td>
                        <td className="max-w-xs px-4 py-3 text-slate-600">
                          <div className="line-clamp-2">{sup.address ?? "-"}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-800">
                          {sup.purchaseOrderCount} PO
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                              sup.isActive
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {sup.isActive ? "Aktif" : "Arsip"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {sup.isActive && (
                              <Link
                                href={`/purchases?supplierId=${sup.id}`}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-pine px-2.5 text-[11px] font-bold text-white hover:bg-pine-deep"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                Buat PO
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(sup)}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleArchive(sup)}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                            >
                              {sup.isActive ? "Arsipkan" : "Aktifkan"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </main>

      {/* Modal Tambah / Ubah Pemasok */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
        >
          <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2
                id="supplier-modal-title"
                className="font-display text-base font-extrabold text-ink"
              >
                {editing ? "Ubah Data Pemasok" : "Tambah Pemasok Baru"}
              </h2>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setModalOpen(false)}
                className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="space-y-3 overflow-y-auto p-5 text-xs"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Nama Pemasok *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Contoh: PT Sumber Sembako"
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Kode Pemasok (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="Otomatis: SUP-XXXX"
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 font-mono uppercase text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Nama Sales / Kontak
                  </label>
                  <input
                    type="text"
                    value={formContact}
                    onChange={(e) => setFormContact(e.target.value)}
                    placeholder="Contoh: Pak Hendra"
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Telepon / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Email
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="sales@pemasok.co.id"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Alamat Gudang / Kantor
                </label>
                <textarea
                  rows={2}
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Alamat lengkap pemasok"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Catatan (Jadwal Kirim / Syarat Pembayaran)
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Contoh: Kirim setiap Selasa & Jumat"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-10 rounded-xl bg-copper px-5 font-bold text-white hover:bg-copper-hover disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan Pemasok"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
