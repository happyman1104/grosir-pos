"use client";

import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  Search,
  Tag,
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
import type { PromoDiscountType } from "@/types/enums";
import type { LoyaltyConfigDTO, PromoVoucherDTO } from "@/types/loyalty";

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

function formatRupiah(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

const DISCOUNT_TYPE_LABEL: Record<PromoDiscountType, string> = {
  PERCENT: "Diskon Persen (%)",
  FIXED: "Diskon Nominal (Rp)",
  FREE_DELIVERY: "Potongan / Gratis Ongkir",
};

export default function PromosPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [vouchers, setVouchers] = useState<PromoVoucherDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Pengaturan Poin Member
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(true);
  const [earnRateAmount, setEarnRateAmount] = useState("10000");
  const [pointValue, setPointValue] = useState("100");
  const [savingLoyalty, setSavingLoyalty] = useState(false);

  // Modal Tambah / Ubah Voucher
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PromoVoucherDTO | null>(null);
  const [savingVoucher, setSavingVoucher] = useState(false);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [discountType, setDiscountType] =
    useState<PromoDiscountType>("PERCENT");
  const [discountValue, setDiscountValue] = useState("10");
  const [maxDiscountAmount, setMaxDiscountAmount] = useState("25000");
  const [minOrderAmount, setMinOrderAmount] = useState("50000");
  const [usageLimit, setUsageLimit] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [isPublic, setIsPublic] = useState(true);

  const fetchPromos = useCallback(
    async (nextStatus: StatusFilter, nextSearch: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ status: nextStatus });
        if (nextSearch.trim()) qs.set("search", nextSearch.trim());
        const res = await fetch(`/api/promos?${qs.toString()}`, {
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.push("/login?reason=expired");
          return;
        }
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          setError(json?.message ?? "Gagal memuat data promo dan poin.");
          return;
        }
        setVouchers(json.data.vouchers ?? []);
        const cfg = json.data.loyaltyConfig as LoyaltyConfigDTO | undefined;
        if (cfg) {
          setLoyaltyEnabled(cfg.loyaltyEnabled);
          setEarnRateAmount(String(Math.round(Number(cfg.loyaltyEarnRateAmount) || 10000)));
          setPointValue(String(Math.round(Number(cfg.loyaltyPointValue) || 100)));
        }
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
      if (verified.role !== "OWNER" && verified.role !== "ADMIN") {
        setLoading(false);
        return;
      }
      await fetchPromos("ALL", "");
    } catch {
      setAuthError("Gagal terhubung ke server.");
      setLoading(false);
    }
  }, [router, fetchPromos]);

  useEffect(() => {
    bootstrap();
    return () => abortRef.current?.abort();
  }, [bootstrap]);

  function openCreateModal() {
    setEditing(null);
    setCode("");
    setTitle("");
    setDescription("");
    setDiscountType("PERCENT");
    setDiscountValue("10");
    setMaxDiscountAmount("25000");
    setMinOrderAmount("50000");
    setUsageLimit("");
    setStartsAt("");
    setEndsAt("");
    setIsPublic(true);
    setError(null);
    setModalOpen(true);
  }

  function openEditModal(v: PromoVoucherDTO) {
    setEditing(v);
    setCode(v.code);
    setTitle(v.title);
    setDescription(v.description ?? "");
    setDiscountType(v.discountType);
    setDiscountValue(String(Number(v.discountValue)));
    setMaxDiscountAmount(
      v.maxDiscountAmount ? String(Number(v.maxDiscountAmount)) : "",
    );
    setMinOrderAmount(String(Number(v.minOrderAmount)));
    setUsageLimit(v.usageLimit !== null ? String(v.usageLimit) : "");
    setStartsAt(v.startsAt ? v.startsAt.slice(0, 10) : "");
    setEndsAt(v.endsAt ? v.endsAt.slice(0, 10) : "");
    setIsPublic(v.isPublic);
    setError(null);
    setModalOpen(true);
  }

  async function handleSaveVoucher(e: FormEvent) {
    e.preventDefault();
    setSavingVoucher(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        title: title.trim(),
        description: description.trim() || null,
        discountType,
        discountValue,
        maxDiscountAmount:
          discountType === "PERCENT" && maxDiscountAmount.trim()
            ? maxDiscountAmount.trim()
            : null,
        minOrderAmount: minOrderAmount || "0",
        usageLimit: usageLimit.trim() ? Number(usageLimit) : null,
        startsAt: startsAt || null,
        endsAt: endsAt || null,
        isPublic,
      };
      const url = editing ? `/api/promos/${editing.id}` : "/api/promos";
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
            "Gagal menyimpan voucher promo.",
        );
        return;
      }
      setModalOpen(false);
      setSuccessMsg(json.message);
      await fetchPromos(statusFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSavingVoucher(false);
    }
  }

  async function handleToggleActive(v: PromoVoucherDTO) {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/promos/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !v.isActive }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.message ?? "Gagal mengubah status voucher.");
        return;
      }
      setSuccessMsg(
        v.isActive
          ? `Voucher "${v.code}" dinonaktifkan.`
          : `Voucher "${v.code}" diaktifkan kembali.`,
      );
      await fetchPromos(statusFilter, search);
    } catch {
      setError("Gagal terhubung ke server.");
    }
  }

  async function handleSaveLoyalty(e: FormEvent) {
    e.preventDefault();
    setSavingLoyalty(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/loyalty/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loyaltyEnabled,
          loyaltyEarnRateAmount: earnRateAmount,
          loyaltyPointValue: pointValue,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(
          json?.issues?.[0]?.message ??
            json?.message ??
            "Gagal menyimpan pengaturan poin member.",
        );
        return;
      }
      setSuccessMsg(json.message);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSavingLoyalty(false);
    }
  }

  if (loading && !auth) {
    return <PageSkeleton label="Memuat halaman promo dan poin member..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Promo &amp; Poin
          </h1>
          <p className="mt-2 text-xs text-slate-600">{authError}</p>
          <button
            type="button"
            onClick={bootstrap}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const isManager = auth.role === "OWNER" || auth.role === "ADMIN";
  if (!isManager) {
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
              Akses Promo &amp; Poin Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Hanya Pemilik (OWNER) atau Admin yang dapat mengatur voucher promo
              dan program poin member.
            </p>
            <Link
              href="/dashboard"
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white"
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
              Promo &amp; Poin Member
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              Kelola voucher etalase online dan poin belanja terpadu POS + Online.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-sm font-bold text-white shadow-xs transition hover:bg-copper-hover"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Buat Voucher</span>
          </button>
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

        {/* Kartu Pengaturan Program Poin Member */}
        <section className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine-tint text-pine">
                <Award className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-sm font-extrabold text-ink">
                  Program Poin Member (Kasir POS &amp; Online)
                </h2>
                <p className="text-[11px] text-ink-muted">
                  Pelanggan otomatis mendapat poin setiap belanja dan dapat
                  menukarnya di etalase online.
                </p>
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-surface-muted px-3 py-2 text-xs font-bold text-slate-800">
              <input
                type="checkbox"
                checked={loyaltyEnabled}
                onChange={(e) => setLoyaltyEnabled(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-700"
              />
              <span>{loyaltyEnabled ? "Aktif" : "Nonaktif"}</span>
            </label>
          </div>

          <form
            onSubmit={handleSaveLoyalty}
            className="mt-4 grid gap-3 sm:grid-cols-3 sm:items-end"
          >
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Kelipatan Belanja per 1 Poin (Rp)
              </label>
              <input
                type="number"
                min="100"
                required
                value={earnRateAmount}
                onChange={(e) => setEarnRateAmount(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-bold tabular-nums text-slate-900"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Setiap belanja {formatRupiah(earnRateAmount)} = +1 poin
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Nilai Tukar 1 Poin (Rp)
              </label>
              <input
                type="number"
                min="1"
                required
                value={pointValue}
                onChange={(e) => setPointValue(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-bold tabular-nums text-slate-900"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                100 poin = potongan {formatRupiah((Number(pointValue) || 0) * 100)}
              </p>
            </div>

            <div>
              <button
                type="submit"
                disabled={savingLoyalty}
                className="min-h-10 w-full rounded-xl bg-pine px-4 text-xs font-bold text-white transition hover:bg-pine-deep disabled:opacity-50"
              >
                {savingLoyalty ? "Menyimpan..." : "Simpan Aturan Poin"}
              </button>
            </div>
          </form>
        </section>

        {/* Daftar Voucher Promo */}
        <section className="overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-2xs">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-3 gap-1.5 sm:inline-flex">
              {(
                [
                  { id: "ALL", label: "Semua" },
                  { id: "ACTIVE", label: "Aktif" },
                  { id: "INACTIVE", label: "Nonaktif" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    fetchPromos(tab.id, search);
                  }}
                  aria-pressed={statusFilter === tab.id}
                  className={`min-h-9 rounded-xl border px-3 text-xs font-bold transition ${
                    statusFilter === tab.id
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-slate-200 bg-surface-muted text-slate-700 hover:border-emerald-600"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchPromos(statusFilter, search);
              }}
              className="flex flex-1 items-center gap-2 sm:max-w-sm"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kode atau judul voucher..."
                  className="min-h-9 w-full rounded-xl border border-slate-300 bg-surface-muted/60 pr-3 pl-9 text-xs text-slate-900"
                />
              </div>
              <button
                type="submit"
                className="min-h-9 rounded-xl bg-emerald-900 px-3.5 text-xs font-bold text-white"
              >
                Cari
              </button>
            </form>
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs font-semibold text-slate-600">
              Memuat daftar voucher...
            </div>
          ) : vouchers.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <Tag className="mx-auto h-9 w-9 text-slate-400" />
              <div className="mt-2 text-sm font-extrabold text-slate-800">
                Belum Ada Voucher Promo
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Buat voucher diskon atau gratis ongkir agar tampil di etalase
                toko online Anda.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-210 border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-canvas-border bg-surface-muted font-bold text-ink">
                    <th className="px-4 py-3">Kode &amp; Promo</th>
                    <th className="px-4 py-3">Nilai Potongan</th>
                    <th className="px-4 py-3 text-right">Min. Belanja</th>
                    <th className="px-4 py-3 text-right">Pemakaian</th>
                    <th className="px-4 py-3">Masa Berlaku</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vouchers.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-pine-tint px-2 py-0.5 font-mono font-extrabold text-pine">
                            {v.code}
                          </span>
                          {v.isPublic && (
                            <span className="rounded-md bg-copper-tint px-1.5 py-0.5 text-[10px] font-bold text-copper-ink">
                              Etalase
                            </span>
                          )}
                        </div>
                        <div className="mt-1 font-bold text-slate-900">
                          {v.title}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">
                        {v.discountType === "PERCENT" ? (
                          <div>
                            {Number(v.discountValue)}%
                            {v.maxDiscountAmount && (
                              <span className="block text-[11px] font-normal text-slate-500">
                                Maks. {formatRupiah(v.maxDiscountAmount)}
                              </span>
                            )}
                          </div>
                        ) : v.discountType === "FREE_DELIVERY" ? (
                          <div>
                            Gratis Ongkir
                            {Number(v.discountValue) > 0 && (
                              <span className="block text-[11px] font-normal text-slate-500">
                                Maks. {formatRupiah(v.discountValue)}
                              </span>
                            )}
                          </div>
                        ) : (
                          formatRupiah(v.discountValue)
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatRupiah(v.minOrderAmount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-800">
                        {v.usedCount} / {v.usageLimit ?? "Tak terbatas"}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {v.startsAtJakarta || v.endsAtJakarta ? (
                          <div>
                            <div>{v.startsAtJakarta ?? "Langsung"}</div>
                            <div>s/d {v.endsAtJakarta ?? "Seterusnya"}</div>
                          </div>
                        ) : (
                          "Tanpa batas waktu"
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                            v.isActive
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {v.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(v)}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(v)}
                            className="inline-flex min-h-8 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            {v.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Modal Tambah / Ubah Voucher */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="voucher-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
        >
          <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2
                id="voucher-modal-title"
                className="font-display text-base font-extrabold text-ink"
              >
                {editing ? "Ubah Voucher Promo" : "Buat Voucher Promo Baru"}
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
              onSubmit={handleSaveVoucher}
              className="space-y-3 overflow-y-auto p-5 text-xs"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Kode Voucher *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="HEMAT10"
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 font-mono font-bold uppercase text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Jenis Potongan *
                  </label>
                  <select
                    value={discountType}
                    onChange={(e) =>
                      setDiscountType(e.target.value as PromoDiscountType)
                    }
                    className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-900"
                  >
                    {(
                      Object.keys(DISCOUNT_TYPE_LABEL) as PromoDiscountType[]
                    ).map((k) => (
                      <option key={k} value={k}>
                        {DISCOUNT_TYPE_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Judul Promo *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Diskon Sembako Akhir Pekan 10%"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {discountType === "PERCENT"
                      ? "Persentase Diskon (%) *"
                      : discountType === "FREE_DELIVERY"
                        ? "Maks. Potongan Ongkir (0 = penuh)"
                        : "Nominal Diskon (Rp) *"}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-right font-bold tabular-nums text-slate-900"
                  />
                </div>

                {discountType === "PERCENT" ? (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Maksimal Potongan (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={maxDiscountAmount}
                      onChange={(e) => setMaxDiscountAmount(e.target.value)}
                      placeholder="Kosongkan jika bebas"
                      className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-right font-bold tabular-nums text-slate-900"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Kuota Total (Opsional)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={usageLimit}
                      onChange={(e) => setUsageLimit(e.target.value)}
                      placeholder="Kosong = tak terbatas"
                      className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-right font-bold tabular-nums text-slate-900"
                    />
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Minimal Belanja (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-right font-bold tabular-nums text-slate-900"
                  />
                </div>
                {discountType === "PERCENT" && (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">
                      Kuota Total (Opsional)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={usageLimit}
                      onChange={(e) => setUsageLimit(e.target.value)}
                      placeholder="Kosong = tak terbatas"
                      className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-right font-bold tabular-nums text-slate-900"
                    />
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Mulai Berlaku (Opsional)
                  </label>
                  <input
                    type="date"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Berakhir Pada (Opsional)
                  </label>
                  <input
                    type="date"
                    value={endsAt}
                    onChange={(e) => setEndsAt(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Deskripsi Singkat (Opsional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Contoh: Berlaku untuk semua produk sembako"
                  className="min-h-10 w-full rounded-xl border border-slate-300 px-3 text-slate-900"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-surface-muted px-3 py-2.5 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-700"
                />
                <span>
                  Tampilkan pada strip voucher publik di halaman etalase toko
                </span>
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 font-bold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingVoucher}
                  className="min-h-10 rounded-xl bg-copper px-5 font-bold text-white hover:bg-copper-hover disabled:opacity-50"
                >
                  {savingVoucher ? "Menyimpan..." : "Simpan Voucher"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
