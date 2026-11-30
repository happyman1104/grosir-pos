"use client";

import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Lock,
  MapPin,
  Minus,
  MonitorSmartphone,
  Pencil,
  Phone,
  Plus,
  Printer,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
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
import { ChangePasswordModal } from "@/components/layout/ChangePasswordModal";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import type { VerifiedAuthContext } from "@/types/auth";
import type { BusinessType, StockPolicy, TenantRole } from "@/types/enums";
import type {
  StaffMemberDTO,
  StoreManagementDTO,
  TenantProfileDTO,
} from "@/types/settings";

type SettingsTab = "profile" | "stores" | "staff" | "security";

const BUSINESS_TYPE_DESCRIPTIONS: Record<BusinessType, string> = {
  HYBRID:
    "Melayani eceran harian sekaligus harga grosir bertingkat dan multi-satuan (Pcs, Renceng, Dus, Kg).",
  GROSIR:
    "Fokus penjualan partai besar ke warung/reseller dengan satuan besar (Dus, Karung) dan tier kuantitas.",
  KELONTONG:
    "Fokus transaksi cepat eceran harian dengan satuan dasar sederhana dan pencatatan kas laci.",
};

const ROLE_META: Record<
  TenantRole,
  { label: string; badgeClass: string; desc: string }
> = {
  OWNER: {
    label: "OWNER",
    badgeClass: "bg-slate-900 text-white",
    desc: "Akses penuh lintas cabang, ubah profil/struk, kebijakan stok, staf, laporan, dan void/retur.",
  },
  ADMIN: {
    label: "ADMIN",
    badgeClass: "bg-emerald-100 text-emerald-900",
    desc: "Kelola cabang, staf operasional, katalog produk, perangkat, laporan, dan void/retur struk.",
  },
  CASHIER: {
    label: "CASHIER",
    badgeClass: "bg-slate-100 text-slate-800",
    desc: "Transaksi kasir POS, buka/tutup shift, dan data pelanggan pada cabang tugasnya.",
  },
  STOCK_KEEPER: {
    label: "STOCK_KEEPER",
    badgeClass: "bg-amber-100 text-amber-900",
    desc: "Kelola katalog produk, pembelian restok (HPP), dan opname stok pada cabang tugasnya.",
  },
};

const RBAC_MATRIX: {
  capability: string;
  OWNER: boolean;
  ADMIN: boolean;
  CASHIER: boolean;
  STOCK_KEEPER: boolean;
}[] = [
  {
    capability: "Transaksi Kasir (POS) & Parkir Keranjang",
    OWNER: true,
    ADMIN: true,
    CASHIER: true,
    STOCK_KEEPER: false,
  },
  {
    capability: "Buka / Tutup Shift & Mutasi Kas Laci",
    OWNER: true,
    ADMIN: true,
    CASHIER: true,
    STOCK_KEEPER: false,
  },
  {
    capability: "Kelola Produk, Restok HPP & Opname",
    OWNER: true,
    ADMIN: true,
    CASHIER: false,
    STOCK_KEEPER: true,
  },
  {
    capability: "Transfer Stok Antar Cabang",
    OWNER: true,
    ADMIN: true,
    CASHIER: false,
    STOCK_KEEPER: false,
  },
  {
    capability: "Kelola Direktori Pelanggan",
    OWNER: true,
    ADMIN: true,
    CASHIER: true,
    STOCK_KEEPER: false,
  },
  {
    capability: "Void Struk & Retur Sebagian",
    OWNER: true,
    ADMIN: true,
    CASHIER: false,
    STOCK_KEEPER: false,
  },
  {
    capability: "Laporan Laba Kotor & Export Excel (.xlsx)",
    OWNER: true,
    ADMIN: true,
    CASHIER: false,
    STOCK_KEEPER: false,
  },
  {
    capability: "Audit Log & Kelola Staf / Cabang",
    OWNER: true,
    ADMIN: true,
    CASHIER: false,
    STOCK_KEEPER: false,
  },
  {
    capability: "Ubah Profil, Struk & Kebijakan Inti Toko",
    OWNER: true,
    ADMIN: false,
    CASHIER: false,
    STOCK_KEEPER: false,
  },
];

export default function SettingsPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<VerifiedAuthContext | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [loading, setLoading] = useState(true);
  const [showChangePassword, setShowChangePassword] = useState(false);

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

  // Form Profil Toko & Struk
  const [tenantName, setTenantName] = useState("");
  const [businessType, setBusinessType] = useState<BusinessType>("HYBRID");
  const [stockPolicy, setStockPolicy] = useState<StockPolicy>(
    "ALLOW_NEGATIVE_WITH_FLAG",
  );
  const [tenantPhone, setTenantPhone] = useState("");
  const [tenantAddress, setTenantAddress] = useState("");
  const [receiptFooter, setReceiptFooter] = useState("");
  const [showStoreContactOnReceipt, setShowStoreContactOnReceipt] =
    useState(true);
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
    if (
      param === "profile" ||
      param === "stores" ||
      param === "staff" ||
      param === "security"
    ) {
      setActiveTab(param);
    }
  }, []);

  // Tutup modal cabang / staf dengan tombol Escape
  useEffect(() => {
    if (!showStoreModal && !showStaffModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (showStoreModal) setShowStoreModal(false);
        if (showStaffModal) setShowStaffModal(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showStoreModal, showStaffModal]);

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
        setReceiptFooter(tp.receiptFooter ?? "");
        setShowStoreContactOnReceipt(tp.showStoreContactOnReceipt ?? true);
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

  const currentStoreObj = useMemo(
    () => stores.find((s) => s.id === auth?.store.id) ?? null,
    [stores, auth?.store.id],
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
          receiptFooter: receiptFooter.trim() || null,
          showStoreContactOnReceipt,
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
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center bg-canvas text-sm font-semibold text-slate-700"
      >
        Memuat pengaturan toko...
      </div>
    );
  }

  if (!auth) return null;

  if (!isManager) {
    return (
      <WorkspaceShell auth={auth}>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-2xl px-4 py-16"
        >
          <div className="rounded-2xl border border-canvas-border bg-white p-8 text-center shadow-2xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-800">
              <Lock className="h-7 w-7" aria-hidden="true" />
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
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        </main>
      </WorkspaceShell>
    );
  }

  const requiresStoreSelection =
    staffRole === "CASHIER" || staffRole === "STOCK_KEEPER";

  const previewAddress =
    currentStoreObj?.address?.trim() || tenantAddress.trim() || null;
  const previewPhone =
    currentStoreObj?.phone?.trim() || tenantPhone.trim() || null;
  const usingBranchContact = Boolean(
    currentStoreObj?.address?.trim() || currentStoreObj?.phone?.trim(),
  );

  const activeStaffCount = staff.filter((m) => m.isActive).length;

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-6 px-4 py-6"
      >
        {/* Header Halaman & Tab Navigasi */}
        <section className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-900 text-white shadow-xs">
                <Settings className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                  Pengaturan Toko, Struk, Cabang &amp; Staf
                </h1>
                <p className="mt-0.5 text-xs text-slate-600">
                  Setiap perubahan di sini langsung berlaku pada cetak struk
                  kasir 80mm, aturan stok POS, dan hak akses tim{" "}
                  <strong>{auth.tenant.name}</strong>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-900">
                Kebijakan:{" "}
                {stockPolicy === "STRICT_STOCK"
                  ? "Stok Ketat"
                  : "Stok Fleksibel"}
              </span>
              <span className="rounded-lg border border-slate-200 bg-surface-muted px-3 py-1.5 font-bold text-slate-700">
                Cabang Aktif: [{auth.store.code}]
              </span>
            </div>
          </div>

          {/* 4 Tab Utama */}
          <div
            role="tablist"
            aria-label="Kategori pengaturan"
            className="mt-5 grid gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {(
              [
                {
                  id: "profile",
                  label: "1. Profil & Struk 80mm",
                  sub: "Identitas toko, kop/footer struk & kebijakan stok",
                  icon: Printer,
                },
                {
                  id: "stores",
                  label: `2. Cabang / Outlet (${stores.length})`,
                  sub: "Kontak per cabang, cabang utama & pindah outlet",
                  icon: Store,
                },
                {
                  id: "staff",
                  label: `3. Staf & RBAC (${staff.length})`,
                  sub: "Akun tim, reset sandi & matriks hak akses",
                  icon: Users,
                },
                {
                  id: "security",
                  label: "4. Keamanan & Sistem",
                  sub: "Ubah sandi akun Anda, terminal & ringkasan",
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
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectTab(tab.id)}
                  className={`flex min-h-14 items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-emerald-700 bg-emerald-50 shadow-2xs ring-1 ring-emerald-700/20"
                      : "border-slate-200 bg-surface-muted/70 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      active
                        ? "bg-emerald-700 text-white"
                        : "bg-white text-slate-600 shadow-2xs"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-extrabold ${
                        active ? "text-emerald-950" : "text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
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
            role={feedback.type === "error" ? "alert" : "status"}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-bold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 1: PROFIL, STRUK THERMAL 80MM & KEBIJAKAN TOKO                */}
        {/* ================================================================= */}
        {activeTab === "profile" && tenantProfile && (
          <section className="grid gap-5 lg:grid-cols-12">
            {/* Kolom Kiri (7/12): Form Pengaturan */}
            <div className="rounded-2xl border border-canvas-border bg-white p-6 shadow-2xs lg:col-span-7">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Profil Usaha, Kop Struk &amp; Kebijakan Stok
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Kode Tenant:{" "}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-800">
                      {tenantProfile.slug}
                    </code>
                  </p>
                </div>
                {!isOwner && (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Mode Baca (Khusus OWNER)
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveTenantProfile} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="tenant-name"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Nama Usaha / Toko *
                    </label>
                    <input
                      id="tenant-name"
                      type="text"
                      required
                      disabled={!isOwner}
                      value={tenantName}
                      onChange={(e) => setTenantName(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tenant-business-type"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Tipe Bisnis
                    </label>
                    <select
                      id="tenant-business-type"
                      disabled={!isOwner}
                      value={businessType}
                      onChange={(e) =>
                        setBusinessType(e.target.value as BusinessType)
                      }
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                    >
                      <option value="HYBRID">HYBRID (Eceran + Grosir)</option>
                      <option value="GROSIR">GROSIR (Agen / Partai Besar)</option>
                      <option value="KELONTONG">
                        KELONTONG (Eceran Harian)
                      </option>
                    </select>
                    <p className="mt-1 text-[11px] leading-snug text-slate-600">
                      {BUSINESS_TYPE_DESCRIPTIONS[businessType]}
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="tenant-phone"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Nomor Telepon / WhatsApp Pusat
                    </label>
                    <input
                      id="tenant-phone"
                      type="text"
                      disabled={!isOwner}
                      value={tenantPhone}
                      onChange={(e) => setTenantPhone(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tenant-address"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Alamat Pusat (Cadangan Kop Struk)
                    </label>
                    <input
                      id="tenant-address"
                      type="text"
                      disabled={!isOwner}
                      value={tenantAddress}
                      onChange={(e) => setTenantAddress(e.target.value)}
                      placeholder="Alamat utama toko..."
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                    />
                  </div>
                </div>

                {/* Pengaturan Struk Thermal 80mm */}
                <div className="space-y-3 rounded-xl border border-canvas-border bg-surface-muted/70 p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                    <Printer
                      className="h-4 w-4 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>Pengaturan Struk Thermal 80mm</span>
                  </div>

                  <label className="flex min-h-11 items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800">
                    <input
                      type="checkbox"
                      disabled={!isOwner}
                      checked={showStoreContactOnReceipt}
                      onChange={(e) =>
                        setShowStoreContactOnReceipt(e.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-700"
                    />
                    <span>
                      <strong className="block text-slate-900">
                        Tampilkan Alamat &amp; Nomor Telepon di Kop Struk
                      </strong>
                      <span className="text-[11px] text-slate-600">
                        Otomatis memakai kontak cabang aktif; bila kosong,
                        memakai kontak pusat di atas.
                      </span>
                    </span>
                  </label>

                  <div>
                    <label
                      htmlFor="receipt-footer"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Pesan Bawah Struk (Footer)
                    </label>
                    <textarea
                      id="receipt-footer"
                      rows={2}
                      maxLength={255}
                      disabled={!isOwner}
                      value={receiptFooter}
                      onChange={(e) => setReceiptFooter(e.target.value)}
                      placeholder="Contoh: Terima kasih sudah berbelanja. Komplain barang maks 1x24 jam dengan membawa struk."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                    />
                    <div className="mt-1 flex justify-between text-[11px] text-slate-600">
                      <span>
                        Kosongkan untuk teks default: &ldquo;Terima kasih telah
                        berbelanja!&rdquo;
                      </span>
                      <span>{receiptFooter.length}/255</span>
                    </div>
                  </div>
                </div>

                {/* Kebijakan Stok */}
                <div>
                  <div className="mb-2 text-xs font-bold text-slate-700">
                    Kebijakan Stok Saat Transaksi Kasir (POS)
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label
                      className={`rounded-xl border p-4 transition ${
                        stockPolicy === "ALLOW_NEGATIVE_WITH_FLAG"
                          ? "border-emerald-700 bg-emerald-50/70"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      } ${!isOwner ? "opacity-75" : ""}`}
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
                          className="mt-1 h-4 w-4 accent-emerald-700"
                        />
                        <div>
                          <div className="text-sm font-extrabold text-slate-900">
                            Stok Fleksibel (Izinkan Minus + Flag)
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            Kasir tetap bisa transaksi saat barang fisik ada
                            meski stok belum diinput. Sistem menandai transaksi
                            selisih untuk dicek gudang.
                          </p>
                        </div>
                      </div>
                    </label>

                    <label
                      className={`rounded-xl border p-4 transition ${
                        stockPolicy === "STRICT_STOCK"
                          ? "border-emerald-700 bg-emerald-50/70"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      } ${!isOwner ? "opacity-75" : ""}`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="radio"
                          name="stockPolicy"
                          disabled={!isOwner}
                          checked={stockPolicy === "STRICT_STOCK"}
                          onChange={() => setStockPolicy("STRICT_STOCK")}
                          className="mt-1 h-4 w-4 accent-emerald-700"
                        />
                        <div>
                          <div className="text-sm font-extrabold text-slate-900">
                            Stok Ketat (Tolak Jual Jika Habis)
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            Tombol bayar di `/pos` otomatis dikunci bila qty
                            melebihi saldo stok. Cocok untuk kontrol stok
                            disiplin.
                          </p>
                        </div>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Dampak Nyata & Tombol Simpan */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                  <Link
                    href="/pos"
                    className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-emerald-800 hover:underline"
                  >
                    <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                    <span>Uji kebijakan &amp; struk langsung di Kasir (POS)</span>
                  </Link>

                  {isOwner && (
                    <button
                      type="submit"
                      disabled={savingTenant}
                      className="min-h-11 rounded-xl bg-emerald-700 px-6 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {savingTenant
                        ? "Menyimpan..."
                        : "Simpan Pengaturan Toko"}
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Kolom Kanan (5/12): Live Preview Struk Thermal 80mm */}
            <div className="flex flex-col gap-4 lg:col-span-5">
              <div className="rounded-2xl border border-canvas-border border-t-4 border-t-emerald-700 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Pratinjau Struk Thermal 80mm (Live)
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Berubah otomatis mengikuti form di samping sebelum
                      disimpan.
                    </p>
                  </div>
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
                    80mm
                  </span>
                </div>

                {/* Simulasi Kertas Struk 80mm */}
                <div className="mx-auto mt-4 max-w-xs rounded-xl border border-dashed border-slate-300 bg-white p-4 font-mono text-xs text-slate-900 shadow-2xs">
                  <div className="border-b border-dashed border-slate-300 pb-2.5 text-center">
                    <div className="text-sm font-extrabold uppercase tracking-wide">
                      {tenantName.trim() || "NAMA TOKO ANDA"}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-slate-700">
                      [{auth.store.code}] {auth.store.name}
                    </div>
                    {showStoreContactOnReceipt && previewAddress && (
                      <div className="mt-0.5 text-[10px] leading-snug text-slate-600">
                        {previewAddress}
                      </div>
                    )}
                    {showStoreContactOnReceipt && previewPhone && (
                      <div className="mt-0.5 text-[10px] text-slate-600">
                        Telp/WA: {previewPhone}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 border-b border-dashed border-slate-300 py-2 text-[10px]">
                    <div className="flex justify-between">
                      <span className="text-slate-600">No. Struk</span>
                      <span className="font-bold">
                        INV-{auth.store.code}-0001
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Kasir</span>
                      <span>{auth.user.fullName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Pelanggan</span>
                      <span>Warung Pak Budi</span>
                    </div>
                  </div>

                  <div className="space-y-1.5 border-b border-dashed border-slate-300 py-2 text-[11px]">
                    <div>
                      <div className="font-bold">
                        Indomie Mi Goreng Spesial
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-700">
                        <span>5 Dus × Rp 115.000</span>
                        <span className="font-bold">Rp 575.000</span>
                      </div>
                    </div>
                    <div>
                      <div className="font-bold">Minyak Goreng 1 Liter</div>
                      <div className="flex justify-between text-[10px] text-slate-700">
                        <span>2 PCS × Rp 18.500</span>
                        <span className="font-bold">Rp 37.000</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1 py-2 text-[11px]">
                    <div className="flex justify-between text-xs font-extrabold">
                      <span>TOTAL</span>
                      <span>Rp 612.000</span>
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-700">
                      <span>Tunai</span>
                      <span>Rp 650.000</span>
                    </div>
                    <div className="flex justify-between text-[10px] font-bold">
                      <span>Kembalian</span>
                      <span>Rp 38.000</span>
                    </div>
                  </div>

                  <div className="mt-2 border-t border-dashed border-slate-300 pt-2 text-center text-[10px] leading-relaxed text-slate-600">
                    {receiptFooter.trim() || "Terima kasih telah berbelanja!"}
                  </div>
                </div>

                {/* Info Sumber Kontak Kop Struk */}
                <div className="mt-4 rounded-xl border border-slate-200 bg-surface-muted px-3.5 py-2.5 text-[11px] text-slate-700">
                  {showStoreContactOnReceipt ? (
                    usingBranchContact ? (
                      <span>
                        Kop struk saat ini mengambil alamat/telepon khusus{" "}
                        <strong>
                          [{auth.store.code}] {auth.store.name}
                        </strong>
                        . Ubah di tab{" "}
                        <button
                          type="button"
                          onClick={() => selectTab("stores")}
                          className="font-bold text-emerald-800 underline"
                        >
                          Cabang / Outlet
                        </button>{" "}
                        bila perlu.
                      </span>
                    ) : (
                      <span>
                        Cabang [{auth.store.code}] belum memiliki alamat/telepon
                        khusus, sehingga kop struk otomatis memakai kontak{" "}
                        <strong>Pusat</strong> dari form di samping.
                      </span>
                    )
                  ) : (
                    <span>
                      Alamat &amp; nomor telepon sedang disembunyikan dari kop
                      struk. Centang opsi di sebelah kiri untuk menampilkannya.
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 2: CABANG / OUTLET                                            */}
        {/* ================================================================= */}
        {activeTab === "stores" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Daftar Cabang / Outlet ({stores.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Setiap cabang memiliki saldo stok, terminal kasir, kop struk,
                  dan laporan penjualan yang terisolasi rapi.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/devices"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  <MonitorSmartphone className="h-4 w-4" aria-hidden="true" />
                  <span>Kelola Terminal</span>
                </Link>
                <button
                  type="button"
                  onClick={openCreateStoreModal}
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Cabang Baru</span>
                </button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {stores.map((store) => {
                const isCurrentSession = store.id === auth.store.id;
                const hasOwnContact = Boolean(
                  store.phone?.trim() || store.address?.trim(),
                );
                return (
                  <div
                    key={store.id}
                    className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs ${
                      isCurrentSession
                        ? "border-emerald-700 ring-1 ring-emerald-700/20"
                        : "border-canvas-border"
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
                              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                                <Star className="h-3 w-3" aria-hidden="true" />
                                Cabang Utama
                              </span>
                            )}
                            {isCurrentSession && (
                              <span className="rounded-lg bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-900">
                                Sedang Aktif
                              </span>
                            )}
                          </div>
                          <h3 className="mt-2 text-base font-extrabold text-slate-900">
                            {store.name}
                          </h3>
                        </div>

                        <span
                          className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${
                            store.isActive
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {store.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        <div className="flex items-center gap-2">
                          <Phone
                            className="h-3.5 w-3.5 text-slate-600"
                            aria-hidden="true"
                          />
                          <span>
                            {store.phone ?? "Mengikuti telepon pusat"}
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <MapPin
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600"
                            aria-hidden="true"
                          />
                          <span>
                            {store.address ?? "Mengikuti alamat pusat"}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 py-1 font-bold text-slate-700">
                          <MonitorSmartphone
                            className="h-3.5 w-3.5 text-emerald-700"
                            aria-hidden="true"
                          />
                          {store.deviceCount} perangkat
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 py-1 font-bold text-slate-700">
                          <Users
                            className="h-3.5 w-3.5 text-emerald-700"
                            aria-hidden="true"
                          />
                          {store.staffCount} staf ditugaskan
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 py-1 font-bold text-slate-700">
                          <Printer
                            className="h-3.5 w-3.5 text-emerald-700"
                            aria-hidden="true"
                          />
                          {hasOwnContact
                            ? "Kop struk cabang sendiri"
                            : "Kop struk ikut pusat"}
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3.5">
                      {!isCurrentSession && store.isActive && (
                        <button
                          type="button"
                          disabled={switchingStoreId === store.id}
                          onClick={() => handleSwitchToStore(store.id)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <ArrowRightLeft
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {switchingStoreId === store.id
                            ? "Memindahkan..."
                            : "Pindah ke Cabang Ini"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditStoreModal(store)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit Cabang</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 3: STAF & PERAN (RBAC) + MATRIKS HAK AKSES                    */}
        {/* ================================================================= */}
        {activeTab === "staff" && (
          <section className="space-y-5">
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
                    className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-lg font-extrabold tabular-nums text-slate-900">
                        {count}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {meta.desc}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Tabel Staf */}
            <div className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Daftar Anggota Tim &amp; Hak Akses
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Tambahkan kasir, staf gudang, atau admin; gunakan tombol{" "}
                    <strong>Kelola</strong> untuk ubah peran, pindah cabang,
                    nonaktifkan akun, atau reset sandi staf.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateStaffModal}
                  className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Staf Baru</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-180 border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-bold text-slate-700">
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
                          className="transition hover:bg-surface-muted/60"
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
                              <div className="mt-0.5 text-[11px] text-slate-600">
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
                                <div className="text-emerald-800">
                                  Semua Cabang (Lintas Outlet)
                                </div>
                                {member.defaultStoreCode && (
                                  <div className="mt-0.5 text-[11px] font-normal text-slate-600">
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
                              <span className="text-amber-800">
                                Belum ditetapkan
                              </span>
                            )}
                          </td>

                          <td className="px-3 py-3.5 align-top">
                            <span
                              className={`inline-flex rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${
                                member.isActive
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-slate-200 text-slate-700"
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
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
                              >
                                <Pencil
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Kelola</span>
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-slate-600">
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

            {/* Matriks Hak Akses per Peran (RBAC) */}
            <div className="rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs">
              <div className="mb-4">
                <h2 className="text-base font-extrabold text-slate-900">
                  Matriks Hak Akses per Peran (RBAC)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Aturan izin ini ditegakkan otomatis di server API untuk
                  mencegah kasir atau staf gudang mengakses data di luar
                  wewenangnya.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-160 border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-surface-muted font-extrabold text-slate-800">
                      <th className="px-3.5 py-3">Fitur / Aksi Sistem</th>
                      <th className="px-3 py-3 text-center">OWNER</th>
                      <th className="px-3 py-3 text-center">ADMIN</th>
                      <th className="px-3 py-3 text-center">CASHIER</th>
                      <th className="px-3 py-3 text-center">STOCK_KEEPER</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {RBAC_MATRIX.map((row) => (
                      <tr key={row.capability}>
                        <td className="px-3.5 py-2.5 font-semibold text-slate-800">
                          {row.capability}
                        </td>
                        {(
                          ["OWNER", "ADMIN", "CASHIER", "STOCK_KEEPER"] as const
                        ).map((role) => (
                          <td key={role} className="px-3 py-2.5 text-center">
                            {row[role] ? (
                              <span
                                aria-label="Diizinkan"
                                className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800"
                              >
                                <Check
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </span>
                            ) : (
                              <span
                                aria-label="Tidak diizinkan"
                                className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-slate-600"
                              >
                                <Minus
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 4: KEAMANAN AKUN & RINGKASAN KESIAPAN SISTEM                  */}
        {/* ================================================================= */}
        {activeTab === "security" && (
          <section className="grid gap-5 lg:grid-cols-12">
            {/* Keamanan Akun Login Saat Ini */}
            <div className="rounded-2xl border border-canvas-border border-t-4 border-t-emerald-700 bg-white p-6 shadow-2xs lg:col-span-6">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Keamanan Akun Saya
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Ganti kata sandi akun Anda secara berkala. Perubahan sandi
                    dilindungi pembatasan percobaan (*rate limit*) dan langsung
                    tercatat di Audit Log.
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-surface-muted p-4 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Nama Akun</span>
                  <strong className="text-slate-900">
                    {auth.user.fullName}
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Email Login</span>
                  <strong className="text-slate-900">{auth.user.email}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">Peran Aktif</span>
                  <strong className="text-emerald-800">{auth.role}</strong>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowChangePassword(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-xs font-extrabold text-white transition hover:bg-emerald-800"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>Ubah Kata Sandi Akun Saya</span>
                </button>
                <Link
                  href="/audit-logs"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  <span>Lihat Audit Log</span>
                </Link>
              </div>
            </div>

            {/* Ringkasan Kesiapan Operasional */}
            <div className="rounded-2xl border border-canvas-border bg-white p-6 shadow-2xs lg:col-span-6">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Ringkasan Kesiapan Sistem
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Status cepat konfigurasi operasional yang sedang aktif pada
                    browser dan toko Anda.
                  </p>
                </div>
              </div>

              <div className="mt-5 divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-bold text-slate-900">
                      Terminal Kasir Browser Ini
                    </div>
                    <div className="text-slate-600">
                      {auth.device
                        ? `Terhubung ke ${auth.device.deviceCode} (${auth.device.deviceName})`
                        : "Belum terikat ke terminal kasir cabang ini"}
                    </div>
                  </div>
                  <Link
                    href="/devices"
                    className={`inline-flex min-h-11 shrink-0 items-center rounded-xl px-3.5 font-bold transition ${
                      auth.device
                        ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                        : "bg-amber-700 text-white hover:bg-amber-800"
                    }`}
                  >
                    {auth.device ? "Kelola" : "Ikat Terminal"}
                  </Link>
                </div>

                <div className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-bold text-slate-900">
                      Cabang &amp; Staf Aktif
                    </div>
                    <div className="text-slate-600">
                      {activeStores.length} cabang aktif • {activeStaffCount}{" "}
                      anggota tim aktif
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("staff")}
                    className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-slate-300 bg-white px-3.5 font-bold text-slate-800 hover:bg-slate-50"
                  >
                    Kelola Tim
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-bold text-slate-900">
                      Struk Thermal 80mm &amp; Kebijakan Stok
                    </div>
                    <div className="text-slate-600">
                      {stockPolicy === "STRICT_STOCK"
                        ? "Stok Ketat (Tolak Minus)"
                        : "Stok Fleksibel (Izinkan Minus + Flag)"}{" "}
                      •{" "}
                      {showStoreContactOnReceipt
                        ? "Kontak tampil di struk"
                        : "Kontak disembunyikan"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("profile")}
                    className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-slate-300 bg-white px-3.5 font-bold text-slate-800 hover:bg-slate-50"
                  >
                    Atur
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL TAMBAH / EDIT CABANG                                          */}
      {/* =================================================================== */}
      {showStoreModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="store-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="store-modal-title"
                className="text-base font-extrabold text-slate-900"
              >
                {editingStore ? "Edit Data Cabang" : "Tambah Cabang Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowStoreModal(false)}
                aria-label="Tutup modal data cabang"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveStore} className="space-y-4 p-6">
              {storeFormError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700"
                >
                  {storeFormError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="store-code-input"
                    className="mb-1 block text-xs font-bold text-slate-700"
                  >
                    Kode Cabang *
                  </label>
                  <input
                    id="store-code-input"
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    value={storeCode}
                    onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                    placeholder="Contoh: CBG-02"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm font-bold text-slate-900 focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label
                    htmlFor="store-phone-input"
                    className="mb-1 block text-xs font-bold text-slate-700"
                  >
                    Nomor Telepon / WA Cabang
                  </label>
                  <input
                    id="store-phone-input"
                    type="text"
                    value={storePhone}
                    onChange={(e) => setStorePhone(e.target.value)}
                    placeholder="0812..."
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="store-name-input"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Nama Cabang *
                </label>
                <input
                  id="store-name-input"
                  type="text"
                  required
                  minLength={2}
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Contoh: Cabang Pasar Baru"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="store-address-input"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Alamat Cabang (Tampil di Kop Struk Cabang Ini)
                </label>
                <textarea
                  id="store-address-input"
                  rows={2}
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  placeholder="Alamat lengkap cabang..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700"
                />
              </div>

              {editingStore && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-surface-muted p-3.5">
                  <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={storeIsMain}
                      disabled={editingStore.isMain}
                      onChange={(e) => setStoreIsMain(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-emerald-700"
                    />
                    Jadikan Cabang Utama
                    {editingStore.isMain && (
                      <span className="font-normal text-slate-600">
                        (sedang menjadi cabang utama)
                      </span>
                    )}
                  </label>

                  <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={storeIsActive}
                      disabled={
                        editingStore.isMain ||
                        editingStore.id === auth.store.id
                      }
                      onChange={(e) => setStoreIsActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-emerald-700"
                    />
                    Cabang Aktif
                    {editingStore.id === auth.store.id && (
                      <span className="font-normal text-slate-600">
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
                  className="min-h-11 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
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
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="staff-modal-title"
                className="text-base font-extrabold text-slate-900"
              >
                {editingStaff ? "Kelola Data Staf" : "Tambah Akun Staf Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setShowStaffModal(false)}
                aria-label="Tutup modal data staf"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveStaff} className="space-y-4 p-6">
              {staffFormError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700"
                >
                  {staffFormError}
                </div>
              )}

              <div>
                <label
                  htmlFor="staff-fullname-input"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Nama Lengkap *
                </label>
                <input
                  id="staff-fullname-input"
                  type="text"
                  required
                  minLength={2}
                  value={staffFullName}
                  onChange={(e) => setStaffFullName(e.target.value)}
                  placeholder="Contoh: Rina Kasir"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="staff-email-input"
                    className="mb-1 block text-xs font-bold text-slate-700"
                  >
                    Email Login *
                  </label>
                  <input
                    id="staff-email-input"
                    type="email"
                    required
                    disabled={Boolean(editingStaff)}
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="kasir@toko.com"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-phone-input"
                    className="mb-1 block text-xs font-bold text-slate-700"
                  >
                    No. Telepon (opsional)
                  </label>
                  <input
                    id="staff-phone-input"
                    type="text"
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="0812..."
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="staff-role-select"
                    className="mb-1 block text-xs font-bold text-slate-700"
                  >
                    Peran (RBAC) *
                  </label>
                  <select
                    id="staff-role-select"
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
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-bold text-slate-900 focus:border-emerald-700"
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
                  <label
                    htmlFor="staff-store-select"
                    className="mb-1 block text-xs font-bold text-slate-700"
                  >
                    Cabang Penugasan{" "}
                    {requiresStoreSelection ? "*" : "(opsional)"}
                  </label>
                  <select
                    id="staff-store-select"
                    required={requiresStoreSelection}
                    value={staffStoreId}
                    onChange={(e) => setStaffStoreId(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-700"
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
                <label
                  htmlFor="staff-password-input"
                  className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700"
                >
                  <KeyRound
                    className="h-3.5 w-3.5 text-slate-600"
                    aria-hidden="true"
                  />
                  <span>
                    {editingStaff
                      ? "Reset Kata Sandi Baru (kosongkan jika tidak diubah)"
                      : "Kata Sandi Awal (min. 8 karakter) *"}
                  </span>
                </label>
                <input
                  id="staff-password-input"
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
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700"
                />
              </div>

              {editingStaff && (
                <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-surface-muted px-3.5 py-3 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={staffIsActive}
                    disabled={editingStaff.userId === auth.user.id}
                    onChange={(e) => setStaffIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-emerald-700"
                  />
                  Akun staf aktif (dapat login ke toko ini)
                  {editingStaff.userId === auth.user.id && (
                    <span className="font-normal text-slate-600">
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
                  className="min-h-11 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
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

      {showChangePassword && (
        <ChangePasswordModal
          userName={auth.user.fullName}
          userEmail={auth.user.email}
          onClose={() => setShowChangePassword(false)}
        />
      )}
    </WorkspaceShell>
  );
}
