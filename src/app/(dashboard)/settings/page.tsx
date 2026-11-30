"use client";

import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  MapPin,
  MonitorSmartphone,
  Pencil,
  Phone,
  Plus,
  Settings,
  ShieldCheck,
  Star,
  Store,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import type { VerifiedAuthContext } from "@/types/auth";
import type { BusinessType, StockPolicy, TenantRole } from "@/types/enums";
import type {
  StaffMemberDTO,
  StoreManagementDTO,
  TenantProfileDTO,
} from "@/types/settings";

type SettingsTab = "profile" | "stores" | "staff";

const ROLE_META: Record<
  TenantRole,
  { label: string; badgeClass: string; desc: string }
> = {
  OWNER: {
    label: "OWNER",
    badgeClass: "bg-purple-100 text-purple-800",
    desc: "Akses penuh lintas cabang, kebijakan toko, staf, dan pembatalan transaksi.",
  },
  ADMIN: {
    label: "ADMIN",
    badgeClass: "bg-emerald-100 text-emerald-800",
    desc: "Kelola cabang, staf operasional, katalog produk, perangkat, dan void struk.",
  },
  CASHIER: {
    label: "CASHIER",
    badgeClass: "bg-blue-100 text-blue-800",
    desc: "Transaksi kasir POS & data pelanggan, terkunci pada cabang tugasnya.",
  },
  STOCK_KEEPER: {
    label: "STOCK_KEEPER",
    badgeClass: "bg-amber-100 text-amber-800",
    desc: "Kelola katalog produk & penyesuaian stok pada cabang tugasnya.",
  },
};

export default function SettingsPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [loading, setLoading] = useState(true);

  function selectTab(tab: SettingsTab) {
    setActiveTab(tab);
    setFeedback(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param === "profile" || param === "stores" || param === "staff") {
      setActiveTab(param);
    }
  }, []);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Data Utama
  const [tenantProfile, setTenantProfile] = useState<TenantProfileDTO | null>(
    null,
  );
  const [stores, setStores] = useState<StoreManagementDTO[]>([]);
  const [staff, setStaff] = useState<StaffMemberDTO[]>([]);

  // Form Profil Toko
  const [tenantName, setTenantName] = useState("");
  const [businessType, setBusinessType] = useState<BusinessType>("HYBRID");
  const [stockPolicy, setStockPolicy] = useState<StockPolicy>(
    "ALLOW_NEGATIVE_WITH_FLAG",
  );
  const [tenantPhone, setTenantPhone] = useState("");
  const [tenantAddress, setTenantAddress] = useState("");
  const [savingTenant, setSavingTenant] = useState(false);

  // Modal Tambah / Edit Cabang
  const [showStoreModal, setShowStoreModal] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreManagementDTO | null>(
    null,
  );
  const [storeCode, setStoreCode] = useState("");
  const [storeName, setStoreName] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [storeAddress, setStoreAddress] = useState("");
  const [storeIsMain, setStoreIsMain] = useState(false);
  const [storeIsActive, setStoreIsActive] = useState(true);
  const [savingStore, setSavingStore] = useState(false);
  const [storeFormError, setStoreFormError] = useState<string | null>(null);
  const [switchingStoreId, setSwitchingStoreId] = useState<string | null>(null);

  // Modal Tambah / Edit Staf
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMemberDTO | null>(null);
  const [staffFullName, setStaffFullName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState<TenantRole>("CASHIER");
  const [staffStoreId, setStaffStoreId] = useState("");
  const [staffIsActive, setStaffIsActive] = useState(true);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffFormError, setStaffFormError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await fetch("/api/auth/me");
      if (!meRes.ok) {
        router.push("/login");
        return;
      }
      const meJson = await meRes.json();
      const verifiedAuth = meJson.data as VerifiedAuthContext;
      setAuth(verifiedAuth);

      if (verifiedAuth.role !== "OWNER" && verifiedAuth.role !== "ADMIN") {
        return;
      }

      const [tenantRes, storesRes, staffRes] = await Promise.all([
        fetch("/api/settings/tenant"),
        fetch("/api/stores"),
        fetch("/api/staff"),
      ]);

      const [tenantJson, storesJson, staffJson] = await Promise.all([
        tenantRes.json(),
        storesRes.json(),
        staffRes.json(),
      ]);

      if (tenantRes.ok && tenantJson.success) {
        const tp = tenantJson.data as TenantProfileDTO;
        setTenantProfile(tp);
        setTenantName(tp.name);
        setBusinessType(tp.businessType);
        setStockPolicy(tp.stockPolicy);
        setTenantPhone(tp.phone ?? "");
        setTenantAddress(tp.address ?? "");
      }
      if (storesRes.ok && storesJson.success) {
        setStores(storesJson.data ?? []);
      }
      if (staffRes.ok && staffJson.success) {
        setStaff(staffJson.data ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeStores = useMemo(
    () => stores.filter((s) => s.isActive),
    [stores],
  );

  const isOwner = auth?.role === "OWNER";
  const isManager = auth?.role === "OWNER" || auth?.role === "ADMIN";

  async function handleSaveTenantProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setSavingTenant(true);
    try {
      const res = await fetch("/api/settings/tenant", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tenantName.trim(),
          businessType,
          stockPolicy,
          phone: tenantPhone.trim() || null,
          address: tenantAddress.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text:
            json.issues?.[0]?.message ??
            json.message ??
            "Gagal memperbarui profil toko.",
        });
        return;
      }

      setFeedback({ type: "success", text: json.message });
      await loadAll();
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Gagal terhubung ke server." });
    } finally {
      setSavingTenant(false);
    }
  }

  function openCreateStoreModal() {
    setEditingStore(null);
    setStoreCode("");
    setStoreName("");
    setStorePhone("");
    setStoreAddress("");
    setStoreIsMain(false);
    setStoreIsActive(true);
    setStoreFormError(null);
    setShowStoreModal(true);
  }

  function openEditStoreModal(store: StoreManagementDTO) {
    setEditingStore(store);
    setStoreCode(store.code);
    setStoreName(store.name);
    setStorePhone(store.phone ?? "");
    setStoreAddress(store.address ?? "");
    setStoreIsMain(store.isMain);
    setStoreIsActive(store.isActive);
    setStoreFormError(null);
    setShowStoreModal(true);
  }

  async function handleSaveStore(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStoreFormError(null);
    setSavingStore(true);
    try {
      const isEdit = Boolean(editingStore);
      const endpoint = isEdit
        ? `/api/stores/${editingStore!.id}`
        : "/api/stores";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: storeCode.trim().toUpperCase(),
          name: storeName.trim(),
          phone: storePhone.trim() || null,
          address: storeAddress.trim() || null,
          ...(isEdit
            ? { isMain: storeIsMain, isActive: storeIsActive }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setStoreFormError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal menyimpan data cabang.",
        );
        return;
      }

      setShowStoreModal(false);
      setFeedback({ type: "success", text: json.message });
      await loadAll();
      router.refresh();
    } catch {
      setStoreFormError("Gagal terhubung ke server.");
    } finally {
      setSavingStore(false);
    }
  }

  async function handleSwitchToStore(targetStoreId: string) {
    if (!auth) return;
    setSwitchingStoreId(targetStoreId);
    try {
      const res = await fetch("/api/auth/switch-context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: auth.tenant.id,
          storeId: targetStoreId,
        }),
      });
      if (res.ok) {
        window.location.reload();
      }
    } finally {
      setSwitchingStoreId(null);
    }
  }

  function openCreateStaffModal() {
    setEditingStaff(null);
    setStaffFullName("");
    setStaffEmail("");
    setStaffPhone("");
    setStaffPassword("");
    setStaffRole("CASHIER");
    setStaffStoreId(auth?.store.id ?? activeStores[0]?.id ?? "");
    setStaffIsActive(true);
    setStaffFormError(null);
    setShowStaffModal(true);
  }

  function openEditStaffModal(member: StaffMemberDTO) {
    setEditingStaff(member);
    setStaffFullName(member.fullName);
    setStaffEmail(member.email);
    setStaffPhone(member.phone ?? "");
    setStaffPassword("");
    setStaffRole(member.role);
    setStaffStoreId(member.defaultStoreId ?? "");
    setStaffIsActive(member.isActive);
    setStaffFormError(null);
    setShowStaffModal(true);
  }

  async function handleSaveStaff(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStaffFormError(null);
    setSavingStaff(true);
    try {
      const isEdit = Boolean(editingStaff);
      const endpoint = isEdit
        ? `/api/staff/${editingStaff!.memberId}`
        : "/api/staff";
      const method = isEdit ? "PATCH" : "POST";

      const payload = isEdit
        ? {
            fullName: staffFullName.trim(),
            phone: staffPhone.trim() || null,
            role: staffRole,
            defaultStoreId: staffStoreId || null,
            isActive: staffIsActive,
            ...(staffPassword.trim() ? { newPassword: staffPassword } : {}),
          }
        : {
            fullName: staffFullName.trim(),
            email: staffEmail.trim().toLowerCase(),
            phone: staffPhone.trim() || null,
            password: staffPassword,
            role: staffRole,
            defaultStoreId: staffStoreId || null,
          };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setStaffFormError(
          json.issues?.[0]?.message ??
            json.message ??
            "Gagal menyimpan data staf.",
        );
        return;
      }

      setShowStaffModal(false);
      setFeedback({ type: "success", text: json.message });
      await loadAll();
    } catch {
      setStaffFormError("Gagal terhubung ke server.");
    } finally {
      setSavingStaff(false);
    }
  }

  if (loading && !auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
        Memuat pengaturan toko...
      </div>
    );
  }

  if (!auth) return null;

  if (!isManager) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <WorkspaceHeader auth={auth} />
        <main className="mx-auto max-w-2xl px-4 py-16">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <Lock className="h-7 w-7" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-slate-900">
              Akses Pengaturan Terbatas
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Halaman manajemen cabang, staf, dan pengaturan toko hanya dapat
              diakses oleh akun dengan peran <strong>OWNER</strong> atau{" "}
              <strong>ADMIN</strong>. Peran Anda saat ini adalah{" "}
              <strong>{auth.role}</strong>.
            </p>
            <Link
              href="/dashboard"
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const requiresStoreSelection =
    staffRole === "CASHIER" || staffRole === "STOCK_KEEPER";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <WorkspaceHeader auth={auth} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {/* Header Halaman */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-xs">
              <Settings className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Pengaturan Toko, Cabang &amp; Staf
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih salah satu tab di bawah untuk mengelola profil usaha,
                outlet cabang, atau akun tim di{" "}
                <strong>{auth.tenant.name}</strong>.
              </p>
            </div>
          </div>

          {/* Tab Switcher Utama — Lebar Penuh, Jelas & Mudah Dipindai */}
          <div className="mt-5 grid gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-3">
            {(
              [
                {
                  id: "profile",
                  label: "1. Profil & Kebijakan Toko",
                  sub: "Nama usaha, tipe bisnis & kebijakan stok",
                  icon: Building2,
                },
                {
                  id: "stores",
                  label: `2. Cabang / Outlet (${stores.length})`,
                  sub: "Tambah cabang, cabang utama & pindah outlet",
                  icon: Store,
                },
                {
                  id: "staff",
                  label: `3. Staf & Peran RBAC (${staff.length})`,
                  sub: "Akun kasir, staf gudang, admin & reset sandi",
                  icon: ShieldCheck,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-emerald-600 bg-emerald-50/70 shadow-2xs ring-1 ring-emerald-500/20"
                      : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      active
                        ? "bg-emerald-600 text-white"
                        : "bg-white text-slate-500 shadow-2xs"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-extrabold ${
                        active ? "text-emerald-900" : "text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                      {tab.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Banner Feedback */}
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

        {/* ================================================================= */}
        {/* TAB 1: PROFIL & KEBIJAKAN TOKO                                    */}
        {/* ================================================================= */}
        {activeTab === "profile" && tenantProfile && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Profil &amp; Kebijakan Operasional Toko
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Slug Tenant:{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-800">
                    {tenantProfile.slug}
                  </code>
                </p>
              </div>
              {!isOwner && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
                  <Lock className="h-3.5 w-3.5" />
                  Mode Baca (Khusus OWNER yang dapat mengubah)
                </span>
              )}
            </div>

            <form
              onSubmit={handleSaveTenantProfile}
              className="max-w-3xl space-y-5"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Nama Usaha / Toko *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!isOwner}
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Tipe Bisnis
                  </label>
                  <select
                    disabled={!isOwner}
                    value={businessType}
                    onChange={(e) =>
                      setBusinessType(e.target.value as BusinessType)
                    }
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="HYBRID">HYBRID (Eceran + Grosir)</option>
                    <option value="GROSIR">GROSIR (Agen / Partai Besar)</option>
                    <option value="KELONTONG">KELONTONG (Eceran Harian)</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Nomor Telepon / WhatsApp Pusat
                  </label>
                  <input
                    type="text"
                    disabled={!isOwner}
                    value={tenantPhone}
                    onChange={(e) => setTenantPhone(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Alamat Pusat
                  </label>
                  <input
                    type="text"
                    disabled={!isOwner}
                    value={tenantAddress}
                    onChange={(e) => setTenantAddress(e.target.value)}
                    placeholder="Alamat utama toko..."
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
              </div>

              {/* Kebijakan Stok */}
              <div>
                <div className="mb-2 text-xs font-bold text-slate-700">
                  Kebijakan Stok Saat Transaksi Kasir (POS)
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label
                    className={`cursor-pointer rounded-xl border p-4 transition ${
                      stockPolicy === "ALLOW_NEGATIVE_WITH_FLAG"
                        ? "border-emerald-600 bg-emerald-50/60"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    } ${!isOwner ? "cursor-not-allowed opacity-75" : ""}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="stockPolicy"
                        disabled={!isOwner}
                        checked={stockPolicy === "ALLOW_NEGATIVE_WITH_FLAG"}
                        onChange={() =>
                          setStockPolicy("ALLOW_NEGATIVE_WITH_FLAG")
                        }
                        className="mt-1 h-4 w-4 text-emerald-600"
                      />
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          Izinkan Stok Minus (Dengan Peringatan)
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          Cocok untuk toko ramai. Kasir tetap bisa menjual saat
                          barang fisik ada meski stok sistem belum sempat
                          diinput; sistem memberi tanda selisih.
                        </p>
                      </div>
                    </div>
                  </label>

                  <label
                    className={`cursor-pointer rounded-xl border p-4 transition ${
                      stockPolicy === "STRICT_STOCK"
                        ? "border-emerald-600 bg-emerald-50/60"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    } ${!isOwner ? "cursor-not-allowed opacity-75" : ""}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="stockPolicy"
                        disabled={!isOwner}
                        checked={stockPolicy === "STRICT_STOCK"}
                        onChange={() => setStockPolicy("STRICT_STOCK")}
                        className="mt-1 h-4 w-4 text-emerald-600"
                      />
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          Ketat (Tolak Jual Jika Stok Habis)
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          Mencegah stok menjadi negatif. Transaksi kasir dan
                          pengurangan stok otomatis ditolak apabila melebihi
                          saldo tercatat.
                        </p>
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {isOwner && (
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingTenant}
                    className="min-h-11 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {savingTenant
                      ? "Menyimpan..."
                      : "Simpan Pengaturan Toko"}
                  </button>
                </div>
              )}
            </form>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 2: CABANG / OUTLET                                            */}
        {/* ================================================================= */}
        {activeTab === "stores" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Daftar Cabang / Outlet ({stores.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Setiap cabang memiliki saldo stok, terminal kasir, dan laporan
                  penjualan yang terisolasi rapi.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateStoreModal}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                Tambah Cabang Baru
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {stores.map((store) => {
                const isCurrentSession = store.id === auth.store.id;
                return (
                  <div
                    key={store.id}
                    className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs ${
                      isCurrentSession
                        ? "border-emerald-400 ring-1 ring-emerald-200"
                        : "border-slate-200"
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-extrabold text-white">
                              {store.code}
                            </span>
                            {store.isMain && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">
                                <Star className="h-3 w-3" />
                                Cabang Utama
                              </span>
                            )}
                            {isCurrentSession && (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                                Sedang Aktif
                              </span>
                            )}
                          </div>
                          <h3 className="mt-2 text-base font-extrabold text-slate-900">
                            {store.name}
                          </h3>
                        </div>

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                            store.isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {store.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        <div className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          <span>{store.phone ?? "Belum ada nomor telepon"}</span>
                        </div>
                        <div className="flex items-start gap-2">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span>{store.address ?? "Belum ada alamat"}</span>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700">
                          <MonitorSmartphone className="h-3.5 w-3.5 text-blue-600" />
                          {store.deviceCount} perangkat
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-700">
                          <Users className="h-3.5 w-3.5 text-emerald-600" />
                          {store.staffCount} staf ditugaskan
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3.5">
                      {!isCurrentSession && store.isActive && (
                        <button
                          type="button"
                          disabled={switchingStoreId === store.id}
                          onClick={() => handleSwitchToStore(store.id)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          {switchingStoreId === store.id
                            ? "Memindahkan..."
                            : "Pindah ke Cabang Ini"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditStoreModal(store)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit Cabang
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 3: STAF & PERAN (RBAC)                                        */}
        {/* ================================================================= */}
        {activeTab === "staff" && (
          <section className="space-y-4">
            {/* Ringkasan 4 Peran */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(Object.keys(ROLE_META) as TenantRole[]).map((roleKey) => {
                const meta = ROLE_META[roleKey];
                const count = staff.filter(
                  (m) => m.role === roleKey && m.isActive,
                ).length;
                return (
                  <div
                    key={roleKey}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-lg font-extrabold text-slate-900">
                        {count}
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                      {meta.desc}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Tabel Staf */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Daftar Anggota Tim &amp; Hak Akses
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Tambahkan kasir, penjaga stok, atau admin untuk operasional
                    harian toko.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateStaffModal}
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <UserPlus className="h-4 w-4" />
                  Tambah Staf Baru
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-3">Nama &amp; Email</th>
                      <th className="px-3 py-3">Peran</th>
                      <th className="px-3 py-3">Cakupan Cabang</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staff.map((member) => {
                      const isSelf = member.userId === auth.user.id;
                      const canEditThisMember =
                        isOwner || member.role !== "OWNER";
                      const roleMeta = ROLE_META[member.role];

                      return (
                        <tr
                          key={member.memberId}
                          className="transition hover:bg-slate-50/80"
                        >
                          <td className="px-3 py-3.5 align-top">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-slate-900">
                                {member.fullName}
                              </span>
                              {isSelf && (
                                <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  Anda
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-600">
                              {member.email}
                            </div>
                            {member.phone && (
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {member.phone}
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3.5 align-top">
                            <span
                              className={`inline-flex rounded-md px-2.5 py-0.5 text-[11px] font-extrabold ${roleMeta.badgeClass}`}
                            >
                              {roleMeta.label}
                            </span>
                          </td>

                          <td className="px-3 py-3.5 align-top text-xs font-semibold text-slate-700">
                            {member.role === "OWNER" ||
                            member.role === "ADMIN" ? (
                              <div>
                                <div className="text-emerald-700">
                                  Semua Cabang (Lintas Outlet)
                                </div>
                                {member.defaultStoreCode && (
                                  <div className="mt-0.5 text-[11px] font-normal text-slate-500">
                                    Default: [{member.defaultStoreCode}]{" "}
                                    {member.defaultStoreName}
                                  </div>
                                )}
                              </div>
                            ) : member.defaultStoreCode ? (
                              <span>
                                [{member.defaultStoreCode}]{" "}
                                {member.defaultStoreName}
                              </span>
                            ) : (
                              <span className="text-amber-600">
                                Belum ditetapkan
                              </span>
                            )}
                          </td>

                          <td className="px-3 py-3.5 align-top">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                member.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {member.isActive ? "Aktif" : "Nonaktif"}
                            </span>
                          </td>

                          <td className="px-3 py-3.5 text-right align-top">
                            {canEditThisMember ? (
                              <button
                                type="button"
                                onClick={() => openEditStaffModal(member)}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Kelola
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">
                                Dilindungi
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL TAMBAH / EDIT CABANG                                          */}
      {/* =================================================================== */}
      {showStoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-extrabold text-slate-900">
                {editingStore ? "Edit Data Cabang" : "Tambah Cabang Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowStoreModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStore} className="space-y-4 p-6">
              {storeFormError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
                  {storeFormError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Kode Cabang *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    value={storeCode}
                    onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                    placeholder="Contoh: CBG-02"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Nomor Telepon
                  </label>
                  <input
                    type="text"
                    value={storePhone}
                    onChange={(e) => setStorePhone(e.target.value)}
                    placeholder="0812..."
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Nama Cabang *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Contoh: Cabang Pasar Baru"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Alamat Cabang
                </label>
                <textarea
                  rows={2}
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  placeholder="Alamat lengkap cabang..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {editingStore && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={storeIsMain}
                      disabled={editingStore.isMain}
                      onChange={(e) => setStoreIsMain(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Jadikan Cabang Utama
                    {editingStore.isMain && (
                      <span className="font-normal text-slate-500">
                        (sedang menjadi cabang utama)
                      </span>
                    )}
                  </label>

                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={storeIsActive}
                      disabled={
                        editingStore.isMain ||
                        editingStore.id === auth.store.id
                      }
                      onChange={(e) => setStoreIsActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Cabang Aktif
                    {editingStore.id === auth.store.id && (
                      <span className="font-normal text-slate-500">
                        (sedang aktif di sesi ini)
                      </span>
                    )}
                  </label>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStoreModal(false)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingStore}
                  className="min-h-11 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  {savingStore
                    ? "Menyimpan..."
                    : editingStore
                      ? "Simpan Perubahan"
                      : "Tambah Cabang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL TAMBAH / EDIT STAF                                            */}
      {/* =================================================================== */}
      {showStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-extrabold text-slate-900">
                {editingStaff ? "Kelola Data Staf" : "Tambah Akun Staf Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowStaffModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStaff} className="space-y-4 p-6">
              {staffFormError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
                  {staffFormError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={staffFullName}
                  onChange={(e) => setStaffFullName(e.target.value)}
                  placeholder="Contoh: Rina Kasir"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Email Login *
                  </label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingStaff)}
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="kasir@toko.com"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    No. Telepon (opsional)
                  </label>
                  <input
                    type="text"
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="0812..."
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Peran (RBAC) *
                  </label>
                  <select
                    value={staffRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as TenantRole;
                      setStaffRole(nextRole);
                      if (
                        (nextRole === "CASHIER" ||
                          nextRole === "STOCK_KEEPER") &&
                        !staffStoreId &&
                        activeStores[0]
                      ) {
                        setStaffStoreId(activeStores[0].id);
                      }
                    }}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    {isOwner && <option value="OWNER">OWNER</option>}
                    <option value="ADMIN">ADMIN</option>
                    <option value="CASHIER">CASHIER (Kasir)</option>
                    <option value="STOCK_KEEPER">
                      STOCK_KEEPER (Staf Gudang)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Cabang Penugasan {requiresStoreSelection ? "*" : "(opsional)"}
                  </label>
                  <select
                    required={requiresStoreSelection}
                    value={staffStoreId}
                    onChange={(e) => setStaffStoreId(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    {!requiresStoreSelection && (
                      <option value="">Semua Cabang (Default Utama)</option>
                    )}
                    {activeStores.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{s.code}] {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                  {editingStaff
                    ? "Reset Kata Sandi Baru (kosongkan jika tidak diubah)"
                    : "Kata Sandi Awal (min. 8 karakter) *"}
                </label>
                <input
                  type="password"
                  required={!editingStaff}
                  minLength={editingStaff ? undefined : 8}
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  placeholder={
                    editingStaff
                      ? "Isi minimal 8 karakter untuk reset password"
                      : "Minimal 8 karakter"
                  }
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {editingStaff && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={staffIsActive}
                    disabled={editingStaff.userId === auth.user.id}
                    onChange={(e) => setStaffIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                  Akun staf aktif (dapat login ke toko ini)
                  {editingStaff.userId === auth.user.id && (
                    <span className="font-normal text-slate-500">
                      (akun Anda sendiri)
                    </span>
                  )}
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStaffModal(false)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="min-h-11 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  {savingStaff
                    ? "Menyimpan..."
                    : editingStaff
                      ? "Simpan Perubahan"
                      : "Buat Akun Staf"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
