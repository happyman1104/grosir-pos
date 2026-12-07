"use client";

import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  MonitorSmartphone,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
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
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { LocationPinPicker } from "@/components/o2o/LocationPinPicker";
import { StorefrontQrModal } from "@/components/o2o/StorefrontQrModal";
import {
  normalizeWhatsappNumber,
  resolveStoreWhatsapp,
  type StoreWhatsappSource,
} from "@/features/o2o/calculations";
import { formatJakartaDateTime } from "@/lib/date";
import type { VerifiedAuthContext } from "@/types/auth";
import type { BusinessType, StockPolicy, TenantRole } from "@/types/enums";
import type {
  StaffMemberDTO,
  StoreManagementDTO,
  TenantProfileDTO,
} from "@/types/settings";

type SettingsTab = "profile" | "stores" | "staff" | "security";

const STORE_WHATSAPP_SOURCE_LABELS: Record<StoreWhatsappSource, string> = {
  STORE_ONLINE_WA: "WA khusus cabang",
  STORE_PHONE: "Dari telepon cabang",
  TENANT_PHONE: "Mengikuti Profil Usaha",
  NONE: "Belum ada nomor WA seluler",
};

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
    capability: "Void Struk & Retur Langsung (Tanpa PIN Supervisor)",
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
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [tenantName, setTenantName] = useState("");
  const [businessType, setBusinessType] = useState<BusinessType>("HYBRID");
  const [stockPolicy, setStockPolicy] = useState<StockPolicy>(
    "ALLOW_NEGATIVE_WITH_FLAG",
  );
  const [tenantTagline, setTenantTagline] = useState("");
  const [tenantOwnerName, setTenantOwnerName] = useState("");
  const [tenantTaxId, setTenantTaxId] = useState("");
  const [tenantEmail, setTenantEmail] = useState("");
  const [tenantPhone, setTenantPhone] = useState("");
  const [tenantCity, setTenantCity] = useState("");
  const [tenantAddress, setTenantAddress] = useState("");
  const [tenantOperatingHours, setTenantOperatingHours] = useState("");
  const [receiptFooter, setReceiptFooter] = useState("");
  const [showStoreContactOnReceipt, setShowStoreContactOnReceipt] =
    useState(true);
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRatePct, setTaxRatePct] = useState("11");
  const [cashierMaxDiscountPct, setCashierMaxDiscountPct] = useState("0");
  const [savingTenant, setSavingTenant] = useState(false);

  const syncProfileFormFrom = useCallback((tp: TenantProfileDTO) => {
    setTenantName(tp.name);
    setBusinessType(tp.businessType);
    setStockPolicy(tp.stockPolicy);
    setTenantTagline(tp.tagline ?? "");
    setTenantOwnerName(tp.ownerName ?? "");
    setTenantTaxId(tp.taxId ?? "");
    setTenantEmail(tp.email ?? "");
    setTenantPhone(tp.phone ?? "");
    setTenantCity(tp.city ?? "");
    setTenantAddress(tp.address ?? "");
    setTenantOperatingHours(tp.operatingHours ?? "");
    setReceiptFooter(tp.receiptFooter ?? "");
    setShowStoreContactOnReceipt(tp.showStoreContactOnReceipt ?? true);
    setTaxEnabled(Boolean(tp.taxEnabled));
    setTaxRatePct(String(Number(tp.taxRatePct ?? "11")));
    setCashierMaxDiscountPct(
      String(Number(tp.cashierMaxDiscountPct ?? "0")),
    );
  }, []);

  // Modal Tambah / Edit Cabang
  const [showStoreModal, setShowStoreModal] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreManagementDTO | null>(
    null,
  );
  const [storeCode, setStoreCode] = useState("");
  const [storeName, setStoreName] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [storeAddress, setStoreAddress] = useState("");
  const [storeLatitude, setStoreLatitude] = useState("");
  const [storeLongitude, setStoreLongitude] = useState("");
  const [storeIsMain, setStoreIsMain] = useState(false);
  const [storeIsActive, setStoreIsActive] = useState(true);
  const [storeOnlineEnabled, setStoreOnlineEnabled] = useState(false);
  const [storeDeliveryEnabled, setStoreDeliveryEnabled] = useState(true);
  const [storePickupEnabled, setStorePickupEnabled] = useState(true);
  const [storeDeliveryFee, setStoreDeliveryFee] = useState("0");
  const [storeDeliveryFeePerKm, setStoreDeliveryFeePerKm] = useState("0");
  const [storeMaxDeliveryRadiusKm, setStoreMaxDeliveryRadiusKm] = useState("");
  const [storeMinOrderAmount, setStoreMinOrderAmount] = useState("0");
  const [storeFreeDeliveryMin, setStoreFreeDeliveryMin] = useState("");
  const [storeOnlineWhatsapp, setStoreOnlineWhatsapp] = useState("");
  const [storeOnlinePaymentNotes, setStoreOnlinePaymentNotes] = useState("");
  const [copiedShopLink, setCopiedShopLink] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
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
  const [staffSupervisorPin, setStaffSupervisorPin] = useState("");
  const [staffClearSupervisorPin, setStaffClearSupervisorPin] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffFormError, setStaffFormError] = useState<string | null>(null);

  // Pengaturan PIN Supervisor Saya (Tab Keamanan)
  const [myPinCurrentPassword, setMyPinCurrentPassword] = useState("");
  const [mySupervisorPin, setMySupervisorPin] = useState("");
  const [savingMyPin, setSavingMyPin] = useState(false);
  const [myPinFeedback, setMyPinFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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

  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.status === 401 || meRes.status === 403) {
        router.push("/login?reason=expired");
        return;
      }
      if (!meRes.ok) {
        setLoadError(
          `Server sedang mengalami gangguan (HTTP ${meRes.status}). Silakan coba muat ulang.`,
        );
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
        syncProfileFormFrom(tp);
      }
      if (storesRes.ok && storesJson.success) {
        setStores(storesJson.data ?? []);
      }
      if (staffRes.ok && staffJson.success) {
        setStaff(staffJson.data ?? []);
      }
    } catch {
      setLoadError(
        "Gagal terhubung ke server. Periksa koneksi internet lalu coba muat ulang.",
      );
    } finally {
      setLoading(false);
    }
  }, [router, syncProfileFormFrom]);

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

  function handleCancelEditProfile() {
    if (tenantProfile) {
      syncProfileFormFrom(tenantProfile);
    }
    setFeedback(null);
    setIsEditingProfile(false);
  }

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
          tagline: tenantTagline.trim() || null,
          ownerName: tenantOwnerName.trim() || null,
          taxId: tenantTaxId.trim() || null,
          email: tenantEmail.trim() || null,
          phone: tenantPhone.trim() || null,
          city: tenantCity.trim() || null,
          address: tenantAddress.trim() || null,
          operatingHours: tenantOperatingHours.trim() || null,
          receiptFooter: receiptFooter.trim() || null,
          showStoreContactOnReceipt,
          taxEnabled,
          taxRatePct: taxRatePct.trim() || "0",
          cashierMaxDiscountPct: cashierMaxDiscountPct.trim() || "0",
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

      setIsEditingProfile(false);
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
    setStoreLatitude("");
    setStoreLongitude("");
    setStoreDeliveryFeePerKm("0");
    setStoreMaxDeliveryRadiusKm("");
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
    setStoreLatitude(store.latitude ? String(Number(store.latitude)) : "");
    setStoreLongitude(store.longitude ? String(Number(store.longitude)) : "");
    setStoreIsMain(store.isMain);
    setStoreIsActive(store.isActive);
    setStoreOnlineEnabled(store.isOnlineEnabled);
    setStoreDeliveryEnabled(store.onlineDeliveryEnabled);
    setStorePickupEnabled(store.onlinePickupEnabled);
    setStoreDeliveryFee(String(Number(store.deliveryFee)));
    setStoreDeliveryFeePerKm(String(Number(store.deliveryFeePerKm ?? "0")));
    setStoreMaxDeliveryRadiusKm(
      store.maxDeliveryRadiusKm
        ? String(Number(store.maxDeliveryRadiusKm))
        : "",
    );
    setStoreMinOrderAmount(String(Number(store.minOrderAmount)));
    setStoreFreeDeliveryMin(
      store.freeDeliveryMinAmount
        ? String(Number(store.freeDeliveryMinAmount))
        : "",
    );
    setStoreOnlineWhatsapp(store.onlineWhatsapp ?? "");
    setStoreOnlinePaymentNotes(store.onlinePaymentNotes ?? "");
    setStoreFormError(null);
    setShowStoreModal(true);
  }

  async function handleCopyShopLink() {
    if (!auth || typeof window === "undefined") return;
    const url = `${window.location.origin}/shop/${auth.tenant.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShopLink(true);
      setTimeout(() => setCopiedShopLink(false), 2500);
    } catch {
      setFeedback({
        type: "success",
        text: `Tautan etalase toko Anda: ${url}`,
      });
    }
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
          latitude: storeLatitude.trim() || null,
          longitude: storeLongitude.trim() || null,
          ...(isEdit
            ? {
                isMain: storeIsMain,
                isActive: storeIsActive,
                isOnlineEnabled: storeOnlineEnabled,
                onlineDeliveryEnabled: storeDeliveryEnabled,
                onlinePickupEnabled: storePickupEnabled,
                deliveryFee: storeDeliveryFee.trim() || "0",
                deliveryFeePerKm: storeDeliveryFeePerKm.trim() || "0",
                maxDeliveryRadiusKm: storeMaxDeliveryRadiusKm.trim() || null,
                minOrderAmount: storeMinOrderAmount.trim() || "0",
                freeDeliveryMinAmount: storeFreeDeliveryMin.trim() || null,
                onlineWhatsapp: storeOnlineWhatsapp.trim() || null,
                onlinePaymentNotes: storeOnlinePaymentNotes.trim() || null,
              }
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
    setFeedback(null);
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
        return;
      }
      const json = await res.json().catch(() => null);
      setFeedback({
        type: "error",
        text: json?.message ?? "Gagal berpindah cabang.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Tidak dapat terhubung ke server saat berpindah cabang.",
      });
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
    setStaffSupervisorPin("");
    setStaffClearSupervisorPin(false);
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
    setStaffSupervisorPin("");
    setStaffClearSupervisorPin(false);
    setStaffFormError(null);
    setShowStaffModal(true);
  }

  async function handleSaveMySupervisorPin(
    e: FormEvent<HTMLFormElement>,
  ) {
    e.preventDefault();
    setMyPinFeedback(null);
    const cleanedPin = mySupervisorPin.replace(/\D/g, "");
    if (cleanedPin.length !== 6) {
      setMyPinFeedback({
        type: "error",
        text: "PIN Supervisor harus tepat 6 digit angka.",
      });
      return;
    }
    if (!myPinCurrentPassword) {
      setMyPinFeedback({
        type: "error",
        text: "Masukkan kata sandi akun Anda untuk konfirmasi.",
      });
      return;
    }

    setSavingMyPin(true);
    try {
      const res = await fetch("/api/auth/set-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: myPinCurrentPassword,
          pin: cleanedPin,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMyPinFeedback({
          type: "error",
          text:
            json.issues?.[0]?.message ??
            json.message ??
            "Gagal menyimpan PIN Supervisor.",
        });
        return;
      }
      setMyPinCurrentPassword("");
      setMySupervisorPin("");
      setMyPinFeedback({
        type: "success",
        text: json.message ?? "PIN Supervisor berhasil disimpan.",
      });
      await loadAll();
    } catch {
      setMyPinFeedback({
        type: "error",
        text: "Gagal terhubung ke server.",
      });
    } finally {
      setSavingMyPin(false);
    }
  }

  async function handleClearMySupervisorPin() {
    setMyPinFeedback(null);
    if (!myPinCurrentPassword) {
      setMyPinFeedback({
        type: "error",
        text: "Masukkan kata sandi akun Anda terlebih dahulu untuk menghapus PIN.",
      });
      return;
    }
    setSavingMyPin(true);
    try {
      const res = await fetch("/api/auth/set-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: myPinCurrentPassword,
          clearPin: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMyPinFeedback({
          type: "error",
          text: json.message ?? "Gagal menghapus PIN Supervisor.",
        });
        return;
      }
      setMyPinCurrentPassword("");
      setMySupervisorPin("");
      setMyPinFeedback({
        type: "success",
        text: json.message ?? "PIN Supervisor berhasil dihapus.",
      });
      await loadAll();
    } catch {
      setMyPinFeedback({
        type: "error",
        text: "Gagal terhubung ke server.",
      });
    } finally {
      setSavingMyPin(false);
    }
  }

  async function handleSaveStaff(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStaffFormError(null);
    const cleanedSupervisorPin = staffSupervisorPin.replace(/\D/g, "");
    const canHavePin = staffRole === "OWNER" || staffRole === "ADMIN";
    if (
      canHavePin &&
      !staffClearSupervisorPin &&
      cleanedSupervisorPin.length > 0 &&
      cleanedSupervisorPin.length !== 6
    ) {
      setStaffFormError("PIN Supervisor harus tepat 6 digit angka.");
      return;
    }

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
            ...(canHavePin && staffClearSupervisorPin
              ? { clearSupervisorPin: true }
              : canHavePin && cleanedSupervisorPin.length === 6
                ? { supervisorPin: cleanedSupervisorPin }
                : {}),
          }
        : {
            fullName: staffFullName.trim(),
            email: staffEmail.trim().toLowerCase(),
            phone: staffPhone.trim() || null,
            password: staffPassword,
            role: staffRole,
            defaultStoreId: staffStoreId || null,
            ...(canHavePin && cleanedSupervisorPin.length === 6
              ? { supervisorPin: cleanedSupervisorPin }
              : {}),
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
    return <PageSkeleton label="Memuat pengaturan toko, cabang, dan staf..." />;
  }

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-canvas-border bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-extrabold text-slate-900">
            Gagal Memuat Pengaturan Toko
          </h1>
          <p className="mt-2 text-xs text-slate-600">
            {loadError ?? "Terjadi kendala saat memuat pengaturan."}
          </p>
          <button
            type="button"
            onClick={loadAll}
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            Coba Muat Ulang
          </button>
        </div>
      </div>
    );
  }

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

  const tenantWaNormalized = normalizeWhatsappNumber(tenantProfile?.phone);
  const storesWithCustomWa = stores.filter((store) => {
    if (!store.isOnlineEnabled) return false;
    const resolved = resolveStoreWhatsapp({
      storeOnlineWhatsapp: store.onlineWhatsapp,
      storePhone: store.phone,
      tenantPhone: tenantProfile?.phone,
    });
    return (
      resolved.source !== "TENANT_PHONE" &&
      resolved.normalized !== null &&
      resolved.normalized !== tenantWaNormalized
    );
  });

  const modalResolvedWa = resolveStoreWhatsapp({
    storeOnlineWhatsapp,
    storePhone,
    tenantPhone: tenantProfile?.phone ?? tenantPhone,
  });
  const modalOnlineWaInvalid =
    Boolean(storeOnlineWhatsapp.trim()) &&
    normalizeWhatsappNumber(storeOnlineWhatsapp) === null;

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6 ${showQrModal ? "print:hidden" : ""}`}
      >
        {/* Header Kompak & 4 Tab Utama */}
        <section className="space-y-4">
          <div className="ledger-divider flex flex-col justify-between gap-3 pb-3 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
                Pengaturan
              </h1>
              <p className="mt-0.5 text-xs text-ink-muted">
                Profil usaha, format struk, cabang, staf, dan keamanan akun.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-xl bg-pine px-3 py-1.5 font-bold text-white shadow-xs">
                {stockPolicy === "STRICT_STOCK"
                  ? "Stok Ketat"
                  : "Stok Fleksibel"}
              </span>
            </div>
          </div>

          {/* 4 Tab Utama */}
          <div
            role="tablist"
            aria-label="Kategori pengaturan"
            className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            {(
              [
                {
                  id: "profile",
                  label: "1. Profil & Struk",
                  sub: "Kop struk, PPN & kebijakan stok",
                  icon: Printer,
                },
                {
                  id: "stores",
                  label: `2. Cabang (${stores.length})`,
                  sub: "Outlet, etalase online & QR",
                  icon: Store,
                },
                {
                  id: "staff",
                  label: `3. Staf & Peran (${staff.length})`,
                  sub: "Akun tim, PIN & hak akses",
                  icon: Users,
                },
                {
                  id: "security",
                  label: "4. Keamanan",
                  sub: "Sandi, PIN & kesiapan sistem",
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
                  className={`flex min-h-14 items-start gap-3 rounded-2xl border p-3.5 text-left transition active:scale-[0.99] ${
                    active
                      ? "border-pine bg-pine text-white shadow-sm"
                      : "border-canvas-border bg-white text-ink hover:border-pine"
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      active
                        ? "bg-copper text-white"
                        : "bg-surface-muted text-pine"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-extrabold ${
                        active ? "text-white" : "text-ink"
                      }`}
                    >
                      {tab.label}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] leading-snug ${
                        active ? "text-[#d8ede4]" : "text-ink-muted"
                      }`}
                    >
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
            {/* Kolom Kiri (7/12): Ringkasan Profil Usaha <-> Mode Edit */}
            <div className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-6 lg:col-span-7">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-slate-900">
                      Profil Usaha, Kop Struk &amp; Kebijakan Stok
                    </h2>
                    {isEditingProfile && (
                      <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                        Sedang Diedit
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Kode Tenant:{" "}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-800">
                      {tenantProfile.slug}
                    </code>{" "}
                    • Diperbarui:{" "}
                    <strong>
                      {formatJakartaDateTime(tenantProfile.updatedAt)} WIB
                    </strong>
                  </p>
                </div>

                {!isOwner ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Mode Baca (Khusus OWNER)
                  </span>
                ) : !isEditingProfile ? (
                  <button
                    type="button"
                    onClick={() => {
                      syncProfileFormFrom(tenantProfile);
                      setFeedback(null);
                      setIsEditingProfile(true);
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit Profil Usaha</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCancelEditProfile}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Batalkan</span>
                  </button>
                )}
              </div>

              {/* MODE 1: RINGKASAN PROFIL USAHA LENGKAP */}
              {!isEditingProfile ? (
                <div className="space-y-5">
                  {/* Kelompok A: Identitas & Legalitas */}
                  <div className="rounded-xl border border-slate-200 bg-surface-muted/60 p-4">
                    <div className="mb-3 text-xs font-extrabold text-slate-900">
                      Identitas &amp; Legalitas Usaha
                    </div>
                    <dl className="grid gap-3 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="font-semibold text-slate-600">
                          Nama Usaha / Toko
                        </dt>
                        <dd className="mt-0.5 text-sm font-extrabold text-slate-900">
                          {tenantProfile.name}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-600">
                          Tipe Bisnis
                        </dt>
                        <dd className="mt-0.5 font-bold text-emerald-800">
                          {tenantProfile.businessType}
                        </dd>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                          {BUSINESS_TYPE_DESCRIPTIONS[tenantProfile.businessType]}
                        </p>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-600">
                          Tagline Kop Struk
                        </dt>
                        <dd className="mt-0.5 font-semibold text-slate-900">
                          {tenantProfile.tagline || (
                            <span className="font-normal text-slate-600">
                              Belum diisi
                            </span>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-600">
                          Pemilik / Penanggung Jawab
                        </dt>
                        <dd className="mt-0.5 font-semibold text-slate-900">
                          {tenantProfile.ownerName || (
                            <span className="font-normal text-slate-600">
                              Belum diisi
                            </span>
                          )}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-slate-600">
                          NPWP / NIB Usaha
                        </dt>
                        <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                          {tenantProfile.taxId || (
                            <span className="font-sans font-normal text-slate-600">
                              Belum diisi (opsional)
                            </span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Kelompok B: Kontak, Lokasi & Jam Operasional */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="mb-3 text-xs font-extrabold text-slate-900">
                      Kontak, Lokasi Pusat &amp; Jam Operasional
                    </div>
                    <dl className="grid gap-3 text-xs sm:grid-cols-2">
                      <div className="flex items-start gap-2">
                        <Phone
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <div>
                          <dt className="font-semibold text-slate-600">
                            Telepon / WhatsApp Pusat
                          </dt>
                          <dd className="mt-0.5 font-bold text-slate-900">
                            {tenantProfile.phone || "Belum diisi"}
                          </dd>
                          {storesWithCustomWa.length > 0 && (
                            <div className="mt-2 rounded-lg border border-canvas-border bg-[#faf7f2] p-2.5 text-[11px] leading-snug text-ink-muted">
                              <div>
                                {storesWithCustomWa.length} cabang online
                                memakai nomor WA cabang sendiri.
                              </div>
                              <button
                                type="button"
                                onClick={() => selectTab("stores")}
                                className="mt-1.5 inline-flex min-h-11 items-center rounded-lg border border-canvas-border bg-white px-3 text-[11px] font-extrabold text-pine transition hover:bg-pine-tint"
                              >
                                Kelola di Tab Cabang
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Mail
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <div>
                          <dt className="font-semibold text-slate-600">
                            Email Resmi Toko
                          </dt>
                          <dd className="mt-0.5 font-bold text-slate-900">
                            {tenantProfile.email || "Belum diisi"}
                          </dd>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <div>
                          <dt className="font-semibold text-slate-600">
                            Kota / Kabupaten
                          </dt>
                          <dd className="mt-0.5 font-bold text-slate-900">
                            {tenantProfile.city || "Belum diisi"}
                          </dd>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Clock
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <div>
                          <dt className="font-semibold text-slate-600">
                            Jam Operasional
                          </dt>
                          <dd className="mt-0.5 font-bold text-slate-900">
                            {tenantProfile.operatingHours || "Belum diisi"}
                          </dd>
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-slate-600">
                          Alamat Pusat (Cadangan Kop Struk)
                        </dt>
                        <dd className="mt-0.5 font-semibold text-slate-900">
                          {tenantProfile.address || "Belum diisi"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Kelompok C: Struk 80mm & Kebijakan Stok */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="mb-3 text-xs font-extrabold text-slate-900">
                      Pengaturan Struk 80mm &amp; Kebijakan Stok POS
                    </div>
                    <dl className="space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <dt className="font-semibold text-slate-600">
                          Kontak di Kop Struk
                        </dt>
                        <dd className="font-bold text-slate-900">
                          {tenantProfile.showStoreContactOnReceipt
                            ? "Ditampilkan (otomatis cabang / pusat)"
                            : "Disembunyikan"}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-slate-600">
                          Pesan Bawah Struk (Footer)
                        </dt>
                        <dd className="mt-0.5 rounded-lg bg-surface-muted px-3 py-2 font-mono text-[11px] text-slate-800">
                          {tenantProfile.receiptFooter?.trim() ||
                            "Terima kasih telah berbelanja!"}
                        </dd>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <dt className="font-semibold text-slate-600">
                          Kebijakan Stok Kasir
                        </dt>
                        <dd>
                          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-extrabold text-emerald-900">
                            {tenantProfile.stockPolicy === "STRICT_STOCK"
                              ? "Stok Ketat (Tolak Jual Jika Habis)"
                              : "Stok Fleksibel (Izinkan Minus + Flag)"}
                          </span>
                        </dd>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <dt className="font-semibold text-slate-600">
                          Pajak Penjualan (PPN Eksklusif)
                        </dt>
                        <dd>
                          <span
                            className={`rounded-lg px-2.5 py-1 font-extrabold ${
                              tenantProfile.taxEnabled
                                ? "bg-emerald-50 text-emerald-900"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {tenantProfile.taxEnabled
                              ? `Aktif (${Number(tenantProfile.taxRatePct)}%)`
                              : "Nonaktif"}
                          </span>
                        </dd>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <dt className="font-semibold text-slate-600">
                          Batas Diskon Kasir (Tanpa PIN Supervisor)
                        </dt>
                        <dd>
                          <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-extrabold text-amber-900">
                            {Number(tenantProfile.cashierMaxDiscountPct) > 0
                              ? `Maks. ${Number(tenantProfile.cashierMaxDiscountPct)}%`
                              : "0% (Semua diskon butuh PIN Supervisor)"}
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Baris Aksi Bawah */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                    <Link
                      href="/pos"
                      className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-emerald-800 hover:underline"
                    >
                      <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                      <span>
                        Uji kebijakan &amp; struk langsung di Kasir (POS)
                      </span>
                    </Link>

                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => {
                          syncProfileFormFrom(tenantProfile);
                          setFeedback(null);
                          setIsEditingProfile(true);
                        }}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit Profil Usaha</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* MODE 2: FORM EDIT PROFIL USAHA LENGKAP */
                <form onSubmit={handleSaveTenantProfile} className="space-y-5">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-950">
                    Mode edit aktif. Pratinjau struk 80mm di kanan berubah
                    otomatis.
                  </div>

                  {/* Grup 1: Identitas & Legalitas */}
                  <div className="space-y-3.5">
                    <div className="text-xs font-extrabold text-slate-900">
                      1. Identitas &amp; Legalitas Usaha
                    </div>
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
                          <option value="HYBRID">
                            HYBRID (Eceran + Grosir)
                          </option>
                          <option value="GROSIR">
                            GROSIR (Agen / Partai Besar)
                          </option>
                          <option value="KELONTONG">
                            KELONTONG (Eceran Harian)
                          </option>
                        </select>
                        <p className="mt-1 text-[11px] leading-snug text-slate-600">
                          {BUSINESS_TYPE_DESCRIPTIONS[businessType]}
                        </p>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="tenant-tagline"
                        className="mb-1.5 block text-xs font-bold text-slate-700"
                      >
                        Tagline / Subjudul Kop Struk (Opsional)
                      </label>
                      <input
                        id="tenant-tagline"
                        type="text"
                        maxLength={150}
                        disabled={!isOwner}
                        value={tenantTagline}
                        onChange={(e) => setTenantTagline(e.target.value)}
                        placeholder="Contoh: Agen Sembako & Grosir Kebutuhan Harian"
                        className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="tenant-owner-name"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Nama Pemilik / Penanggung Jawab
                        </label>
                        <input
                          id="tenant-owner-name"
                          type="text"
                          maxLength={150}
                          disabled={!isOwner}
                          value={tenantOwnerName}
                          onChange={(e) => setTenantOwnerName(e.target.value)}
                          placeholder="Contoh: H. Ahmad Fauzi"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="tenant-tax-id"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          NPWP / NIB (Opsional)
                        </label>
                        <input
                          id="tenant-tax-id"
                          type="text"
                          maxLength={50}
                          disabled={!isOwner}
                          value={tenantTaxId}
                          onChange={(e) => setTenantTaxId(e.target.value)}
                          placeholder="Contoh: 01.234.567.8-407.000"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Grup 2: Kontak, Lokasi & Jam Operasional */}
                  <div className="space-y-3.5 border-t border-slate-200 pt-4">
                    <div className="text-xs font-extrabold text-slate-900">
                      2. Kontak, Lokasi Pusat &amp; Jam Operasional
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
                          maxLength={30}
                          disabled={!isOwner}
                          value={tenantPhone}
                          onChange={(e) => setTenantPhone(e.target.value)}
                          placeholder="Contoh: 081234567890"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="tenant-email"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Email Resmi Toko (Opsional)
                        </label>
                        <input
                          id="tenant-email"
                          type="email"
                          maxLength={150}
                          disabled={!isOwner}
                          value={tenantEmail}
                          onChange={(e) => setTenantEmail(e.target.value)}
                          placeholder="Contoh: admin@tokomajujaya.id"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="tenant-city"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Kota / Kabupaten
                        </label>
                        <input
                          id="tenant-city"
                          type="text"
                          maxLength={100}
                          disabled={!isOwner}
                          value={tenantCity}
                          onChange={(e) => setTenantCity(e.target.value)}
                          placeholder="Contoh: Kota Bekasi, Jawa Barat"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="tenant-operating-hours"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Jam Operasional
                        </label>
                        <input
                          id="tenant-operating-hours"
                          type="text"
                          maxLength={120}
                          disabled={!isOwner}
                          value={tenantOperatingHours}
                          onChange={(e) =>
                            setTenantOperatingHours(e.target.value)
                          }
                          placeholder="Contoh: Setiap hari, 07.00 - 21.00 WIB"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="tenant-address"
                        className="mb-1.5 block text-xs font-bold text-slate-700"
                      >
                        Alamat Lengkap Pusat (Cadangan Kop Struk)
                      </label>
                      <textarea
                        id="tenant-address"
                        rows={2}
                        maxLength={500}
                        disabled={!isOwner}
                        value={tenantAddress}
                        onChange={(e) => setTenantAddress(e.target.value)}
                        placeholder="Alamat lengkap jalan, nomor, kelurahan/kecamatan..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600"
                      />
                    </div>
                  </div>

                  {/* Grup 3: Pengaturan Struk Thermal 80mm */}
                  <div className="space-y-3 rounded-xl border border-canvas-border bg-surface-muted/70 p-4">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                      <Printer
                        className="h-4 w-4 text-emerald-700"
                        aria-hidden="true"
                      />
                      <span>3. Pengaturan Struk Thermal 80mm</span>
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
                          Kosongkan untuk teks default: &ldquo;Terima kasih
                          telah berbelanja!&rdquo;
                        </span>
                        <span>{receiptFooter.length}/255</span>
                      </div>
                    </div>
                  </div>

                  {/* Grup 4: Kebijakan Stok */}
                  <div>
                    <div className="mb-2 text-xs font-bold text-slate-700">
                      4. Kebijakan Stok Saat Transaksi Kasir (POS)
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
                              Stok Fleksibel
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">
                              Izinkan transaksi saat stok minus dengan penandaan
                              selisih.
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
                              Stok Ketat
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">
                              Tolak penjualan otomatis jika stok tidak cukup.
                            </p>
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Grup 5: Pajak PPN & Kontrol Diskon Kasir */}
                  <div className="space-y-3 rounded-xl border border-canvas-border bg-surface-muted/70 p-4">
                    <div className="text-xs font-extrabold text-slate-900">
                      5. Pajak Penjualan (PPN Eksklusif) &amp; Kontrol Diskon Kasir
                    </div>

                    <label className="flex min-h-11 items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800">
                      <input
                        type="checkbox"
                        disabled={!isOwner}
                        checked={taxEnabled}
                        onChange={(e) => setTaxEnabled(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-700"
                      />
                      <span>
                        <strong className="block text-slate-900">
                          Aktifkan Pajak Penjualan (PPN Eksklusif)
                        </strong>
                        <span className="text-[11px] text-slate-600">
                          Dihitung otomatis di atas subtotal setelah diskon dan
                          ditampilkan pada layar POS serta struk 80mm.
                        </span>
                      </span>
                    </label>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="tenant-tax-rate"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Tarif PPN (%)
                        </label>
                        <input
                          id="tenant-tax-rate"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          disabled={!isOwner || !taxEnabled}
                          value={taxRatePct}
                          onChange={(e) => setTaxRatePct(e.target.value)}
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-500"
                        />
                        <p className="mt-1 text-[11px] text-slate-600">
                          Tarif standar Indonesia saat ini 11% (dapat diubah 0%
                          sampai 100%).
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="tenant-cashier-max-discount"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Batas Diskon Kasir Tanpa PIN (%)
                        </label>
                        <input
                          id="tenant-cashier-max-discount"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          disabled={!isOwner}
                          value={cashierMaxDiscountPct}
                          onChange={(e) =>
                            setCashierMaxDiscountPct(e.target.value)
                          }
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-500"
                        />
                        <p className="mt-1 text-[11px] text-slate-600">
                          Isi 0 jika setiap diskon dari kasir wajib otorisasi
                          PIN Supervisor (OWNER/ADMIN).
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Aksi Simpan & Batal */}
                  <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                    <button
                      type="button"
                      onClick={handleCancelEditProfile}
                      disabled={savingTenant}
                      className="min-h-11 rounded-xl border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      Batalkan Perubahan
                    </button>
                    {isOwner && (
                      <button
                        type="submit"
                        disabled={savingTenant}
                        className="min-h-11 rounded-xl bg-emerald-700 px-6 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {savingTenant ? "Menyimpan..." : "Simpan Perubahan"}
                      </button>
                    )}
                  </div>
                </form>
              )}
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
                      {isEditingProfile
                        ? "Berubah otomatis saat Anda mengedit profil di samping."
                        : "Tampilan struk aktif yang tercetak di layar Kasir (POS)."}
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
                    {tenantTagline.trim() && (
                      <div className="mt-0.5 text-[10px] font-semibold text-slate-600">
                        {tenantTagline.trim()}
                      </div>
                    )}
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
                    {taxEnabled && Number(taxRatePct) > 0 && (
                      <>
                        <div className="flex justify-between text-[10px] text-slate-700">
                          <span>Subtotal</span>
                          <span>Rp 612.000</span>
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-700">
                          <span>PPN ({Number(taxRatePct)}%)</span>
                          <span>
                            Rp{" "}
                            {Math.round(
                              (612000 * Number(taxRatePct)) / 100,
                            ).toLocaleString("id-ID")}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-xs font-extrabold">
                      <span>TOTAL</span>
                      <span>
                        Rp{" "}
                        {(
                          612000 +
                          (taxEnabled && Number(taxRatePct) > 0
                            ? Math.round((612000 * Number(taxRatePct)) / 100)
                            : 0)
                        ).toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-700">
                      <span>Tunai</span>
                      <span>Rp 700.000</span>
                    </div>
                    <div className="flex justify-between text-[10px] font-bold">
                      <span>Kembalian</span>
                      <span>
                        Rp{" "}
                        {Math.max(
                          0,
                          700000 -
                            (612000 +
                              (taxEnabled && Number(taxRatePct) > 0
                                ? Math.round(
                                    (612000 * Number(taxRatePct)) / 100,
                                  )
                                : 0)),
                        ).toLocaleString("id-ID")}
                      </span>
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
            {/* Banner Etalase Belanja Online (O2O) */}
            <div className="rounded-2xl bg-pine p-5 text-white shadow-sm">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold text-[#f3b699]">
                    <Globe className="h-4 w-4" aria-hidden="true" />
                    <span>ETALASE BELANJA ONLINE (O2O)</span>
                  </div>
                  <h2 className="font-display mt-1 text-lg font-extrabold text-white">
                    /shop/{auth.tenant.slug}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#d8ede4]">
                    {stores.filter((s) => s.isActive && s.isOnlineEnabled).length}{" "}
                    cabang aktif menerima pesanan online. Aktifkan etalase &amp;
                    atur ongkir pada tombol <strong>Edit Cabang</strong> di
                    bawah.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQrModal(true)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>QR Poster &amp; WA</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyShopLink}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {copiedShopLink ? "Link Tersalin!" : "Salin Link"}
                    </span>
                  </button>
                  <Link
                    href={`/shop/${auth.tenant.slug}`}
                    target="_blank"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-copper px-4 text-xs font-extrabold text-white transition hover:bg-copper-hover focus-visible:outline-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Buka Etalase</span>
                  </Link>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-canvas-border bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Daftar Cabang / Outlet ({stores.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Stok, terminal kasir, dan laporan terisolasi per cabang.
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
                const resolvedWa = resolveStoreWhatsapp({
                  storeOnlineWhatsapp: store.onlineWhatsapp,
                  storePhone: store.phone,
                  tenantPhone: tenantProfile?.phone,
                });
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
                        <div className="flex items-start gap-2">
                          <MessageCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine"
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-ink">
                            {resolvedWa.raw
                              ? `WA Etalase: ${resolvedWa.raw} (${STORE_WHATSAPP_SOURCE_LABELS[resolvedWa.source]})`
                              : "WA Etalase: Belum ada nomor HP/WA aktif"}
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
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold ${
                            store.isOnlineEnabled
                              ? "bg-pine-tint text-pine"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                          {store.isOnlineEnabled
                            ? `Etalase Online Aktif (Ongkir Rp ${Number(store.deliveryFee).toLocaleString("id-ID")}${Number(store.deliveryFeePerKm) > 0 ? ` + Rp ${Number(store.deliveryFeePerKm).toLocaleString("id-ID")}/km` : ""})`
                            : "Etalase Online Nonaktif"}
                        </span>
                        {store.latitude && store.longitude && (
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                            Pin GPS Aktif
                            {store.maxDeliveryRadiusKm
                              ? ` (Maks. ${Number(store.maxDeliveryRadiusKm)} km)`
                              : ""}
                          </span>
                        )}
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

            {/* Daftar Staf: Kartu Responsif (HP/Tablet) & Tabel (Desktop) */}
            <div className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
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
                  className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 sm:w-auto"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Staf Baru</span>
                </button>
              </div>

              {/* Mode HP & Tablet (< lg): Kartu Staf */}
              <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                {staff.map((member) => {
                  const isSelf = member.userId === auth.user.id;
                  const canEditThisMember =
                    isOwner || member.role !== "OWNER";
                  const roleMeta = ROLE_META[member.role];

                  return (
                    <article
                      key={member.memberId}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-surface-muted/50 p-3.5"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="truncate text-sm font-extrabold text-slate-900">
                                {member.fullName}
                              </h3>
                              {isSelf && (
                                <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  Anda
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-slate-600">
                              {member.email}
                            </div>
                            {member.phone && (
                              <div className="mt-0.5 text-[11px] text-slate-600">
                                {member.phone}
                              </div>
                            )}
                          </div>
                          <span
                            className={`inline-flex shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-extrabold ${
                              member.isActive
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {member.isActive ? "Aktif" : "Nonaktif"}
                          </span>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-600">
                              Peran
                            </span>
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-extrabold ${roleMeta.badgeClass}`}
                            >
                              {roleMeta.label}
                            </span>
                            {member.hasSupervisorPin && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                                <KeyRound
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                PIN Aktif
                              </span>
                            )}
                          </div>
                          <div className="mt-2 border-t border-slate-100 pt-2">
                            <div className="text-[11px] font-bold text-slate-600">
                              Cakupan Cabang
                            </div>
                            <div className="mt-0.5 font-semibold text-slate-800">
                              {member.role === "OWNER" ||
                              member.role === "ADMIN" ? (
                                <span className="text-emerald-800">
                                  Semua Cabang (Lintas Outlet)
                                </span>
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
                            </div>
                            {(member.role === "OWNER" ||
                              member.role === "ADMIN") &&
                              member.defaultStoreCode && (
                                <div className="mt-0.5 text-[11px] text-slate-600">
                                  Default: [{member.defaultStoreCode}]{" "}
                                  {member.defaultStoreName}
                                </div>
                              )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3">
                        {canEditThisMember ? (
                          <button
                            type="button"
                            onClick={() => openEditStaffModal(member)}
                            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
                          >
                            <Pencil
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Kelola Akun Staf</span>
                          </button>
                        ) : (
                          <div className="rounded-xl bg-slate-100 py-2.5 text-center text-xs font-semibold text-slate-600">
                            Dilindungi (Owner)
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Mode Desktop (lg+): Tabel Penuh */}
              <div className="hidden overflow-x-auto lg:block">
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
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded-md px-2.5 py-0.5 text-[11px] font-extrabold ${roleMeta.badgeClass}`}
                              >
                                {roleMeta.label}
                              </span>
                              {member.hasSupervisorPin && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                                  <KeyRound
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  PIN Aktif
                                </span>
                              )}
                            </div>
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
            <div className="rounded-2xl border border-canvas-border bg-white p-4 shadow-2xs sm:p-5">
              <div className="mb-4">
                <h2 className="text-base font-extrabold text-slate-900">
                  Matriks Hak Akses per Peran (RBAC)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Izin ditegakkan otomatis di server API untuk setiap peran.
                </p>
              </div>

              {/* Mode HP (< md): Kartu Ringkas Izin per Fitur */}
              <div className="space-y-2.5 md:hidden">
                {RBAC_MATRIX.map((row) => (
                  <div
                    key={row.capability}
                    className="rounded-xl border border-slate-200 bg-surface-muted/50 p-3 text-xs"
                  >
                    <div className="font-bold text-slate-900">
                      {row.capability}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { key: "OWNER", label: "Owner" },
                          { key: "ADMIN", label: "Admin" },
                          { key: "CASHIER", label: "Kasir" },
                          { key: "STOCK_KEEPER", label: "Gudang" },
                        ] as const
                      ).map((r) => (
                        <div
                          key={r.key}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                            row[r.key]
                              ? "bg-emerald-50 text-emerald-900"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          <span>{r.label}</span>
                          {row[r.key] ? (
                            <Check className="h-3.5 w-3.5 text-emerald-700" aria-label="Diizinkan" />
                          ) : (
                            <Minus className="h-3.5 w-3.5 text-slate-500" aria-label="Tidak diizinkan" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Mode Tablet & Desktop (md+): Tabel Matriks */}
              <div className="hidden overflow-x-auto md:block">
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
                    Ubah kata sandi akun berkala. Seluruh perubahan tercatat di
                    Audit Log.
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
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600">PIN Supervisor</span>
                  <strong
                    className={
                      auth.hasSupervisorPin
                        ? "text-emerald-800"
                        : "text-amber-800"
                    }
                  >
                    {auth.hasSupervisorPin ? "Aktif (6 Digit)" : "Belum Diatur"}
                  </strong>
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

              {/* Pengaturan PIN Supervisor 6 Digit */}
              <form
                onSubmit={handleSaveMySupervisorPin}
                className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-surface-muted/70 p-4"
              >
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900">
                    PIN Supervisor Saya (6 Digit)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    Otorisasi diskon, void, dan retur di kasir tanpa logout.
                  </p>
                </div>

                {myPinFeedback && (
                  <div
                    role={myPinFeedback.type === "error" ? "alert" : "status"}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                      myPinFeedback.type === "success"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-red-200 bg-red-50 text-red-800"
                    }`}
                  >
                    {myPinFeedback.text}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="my-pin-password"
                      className="mb-1 block text-[11px] font-bold text-slate-700"
                    >
                      Kata Sandi Akun Anda *
                    </label>
                    <input
                      id="my-pin-password"
                      type="password"
                      required
                      value={myPinCurrentPassword}
                      onChange={(e) => setMyPinCurrentPassword(e.target.value)}
                      placeholder="Verifikasi sandi login"
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="my-supervisor-pin"
                      className="mb-1 block text-[11px] font-bold text-slate-700"
                    >
                      PIN Baru (6 Digit Angka)
                    </label>
                    <input
                      id="my-supervisor-pin"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={mySupervisorPin}
                      onChange={(e) =>
                        setMySupervisorPin(
                          e.target.value.replace(/\D/g, "").slice(0, 6),
                        )
                      }
                      placeholder="******"
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-bold tracking-[0.35em] text-slate-900 focus:border-emerald-700"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingMyPin || mySupervisorPin.length !== 6}
                    className="inline-flex min-h-11 items-center rounded-xl bg-pine px-4 text-xs font-extrabold text-white transition hover:bg-pine-hover disabled:opacity-50"
                  >
                    {savingMyPin
                      ? "Menyimpan..."
                      : auth.hasSupervisorPin
                        ? "Perbarui PIN Supervisor"
                        : "Simpan PIN Supervisor"}
                  </button>
                  {auth.hasSupervisorPin && (
                    <button
                      type="button"
                      disabled={savingMyPin}
                      onClick={() => void handleClearMySupervisorPin()}
                      className="inline-flex min-h-11 items-center rounded-xl border border-red-200 bg-white px-4 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                    >
                      Hapus PIN
                    </button>
                  )}
                </div>
              </form>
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
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="store-modal-title"
                className="text-base font-extrabold text-slate-900"
              >
                {editingStore ? "Edit Data Cabang & O2O" : "Tambah Cabang Baru"}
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

            <form
              onSubmit={handleSaveStore}
              className="space-y-4 overflow-y-auto p-6"
            >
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

              <LocationPinPicker
                latitude={storeLatitude}
                longitude={storeLongitude}
                onChange={({ latitude, longitude }) => {
                  setStoreLatitude(latitude);
                  setStoreLongitude(longitude);
                }}
                label="Titik Koordinat GPS Cabang (Opsional)"
                helperText="Digunakan untuk deteksi cabang terdekat otomatis dan perhitungan ongkos kirim berbasis jarak per km di etalase online."
                compact
              />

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

              {editingStore && (
                <div className="space-y-3 rounded-xl border border-canvas-border bg-[#faf7f2] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-pine">
                      <Globe
                        className="h-4 w-4 text-copper"
                        aria-hidden="true"
                      />
                      <span>Pengaturan Etalase Online (O2O)</span>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-ink">
                      <input
                        type="checkbox"
                        checked={storeOnlineEnabled}
                        onChange={(e) =>
                          setStoreOnlineEnabled(e.target.checked)
                        }
                        className="h-4 w-4 rounded border-canvas-border accent-pine"
                      />
                      <span>Aktifkan Online</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs font-bold text-ink">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={storeDeliveryEnabled}
                        onChange={(e) =>
                          setStoreDeliveryEnabled(e.target.checked)
                        }
                        className="h-4 w-4 rounded border-canvas-border accent-pine"
                      />
                      <span>Antar Kurir Toko</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={storePickupEnabled}
                        onChange={(e) =>
                          setStorePickupEnabled(e.target.checked)
                        }
                        className="h-4 w-4 rounded border-canvas-border accent-pine"
                      />
                      <span>Ambil di Toko (Pickup)</span>
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="store-delivery-fee"
                        className="mb-1 block text-[11px] font-bold text-ink-muted"
                      >
                        Ongkir Dasar / Flat (Rp)
                      </label>
                      <input
                        id="store-delivery-fee"
                        type="number"
                        min="0"
                        step="500"
                        value={storeDeliveryFee}
                        onChange={(e) => setStoreDeliveryFee(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3 text-sm font-bold text-ink focus:border-pine"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="store-min-order"
                        className="mb-1 block text-[11px] font-bold text-ink-muted"
                      >
                        Min. Belanja Antar (Rp)
                      </label>
                      <input
                        id="store-min-order"
                        type="number"
                        min="0"
                        step="1000"
                        value={storeMinOrderAmount}
                        onChange={(e) => setStoreMinOrderAmount(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3 text-sm font-bold text-ink focus:border-pine"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="store-free-delivery"
                        className="mb-1 block text-[11px] font-bold text-ink-muted"
                      >
                        Gratis Ongkir (&gt;= Rp)
                      </label>
                      <input
                        id="store-free-delivery"
                        type="number"
                        min="0"
                        step="5000"
                        value={storeFreeDeliveryMin}
                        onChange={(e) =>
                          setStoreFreeDeliveryMin(e.target.value)
                        }
                        placeholder="Opsional"
                        className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3 text-sm font-bold text-ink placeholder:font-normal focus:border-pine"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="store-delivery-fee-per-km"
                        className="mb-1 block text-[11px] font-bold text-ink-muted"
                      >
                        Tarif Tambahan per Km (Rp)
                      </label>
                      <input
                        id="store-delivery-fee-per-km"
                        type="number"
                        min="0"
                        step="500"
                        value={storeDeliveryFeePerKm}
                        onChange={(e) =>
                          setStoreDeliveryFeePerKm(e.target.value)
                        }
                        placeholder="0 = ongkir flat"
                        className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3 text-sm font-bold text-ink placeholder:font-normal focus:border-pine"
                      />
                      <p className="mt-1 text-[10px] text-ink-muted">
                        Isi 0 jika hanya menggunakan ongkir flat. Jika &gt; 0, total ongkir = Ongkir Dasar + (Jarak Km x Tarif/Km).
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="store-max-delivery-radius"
                        className="mb-1 block text-[11px] font-bold text-ink-muted"
                      >
                        Batas Radius Antar Maks. (Km)
                      </label>
                      <input
                        id="store-max-delivery-radius"
                        type="number"
                        min="0.5"
                        max="500"
                        step="0.5"
                        value={storeMaxDeliveryRadiusKm}
                        onChange={(e) =>
                          setStoreMaxDeliveryRadiusKm(e.target.value)
                        }
                        placeholder="Kosong = tanpa batas"
                        className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3 text-sm font-bold text-ink placeholder:font-normal focus:border-pine"
                      />
                      <p className="mt-1 text-[10px] text-ink-muted">
                        Pesanan antar di luar radius ini akan ditolak otomatis saat koordinat GPS diisi.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="store-online-wa"
                      className="mb-1 block text-[11px] font-bold text-ink-muted"
                    >
                      Nomor WhatsApp Khusus Pesanan Online (Opsional)
                    </label>
                    <input
                      id="store-online-wa"
                      type="text"
                      value={storeOnlineWhatsapp}
                      onChange={(e) => setStoreOnlineWhatsapp(e.target.value)}
                      placeholder="Kosongkan agar otomatis ikut nomor WA cabang/Profil Usaha"
                      className="min-h-11 w-full rounded-xl border border-canvas-border bg-white px-3 text-sm text-ink focus:border-pine"
                    />
                    {modalOnlineWaInvalid && (
                      <p className="mt-1.5 text-[11px] font-bold text-copper-ink">
                        Nomor WA khusus belum valid sebagai nomor seluler (contoh:
                        0812...). Sistem akan memakai nomor cadangan yang valid.
                      </p>
                    )}
                    <div className="mt-2 rounded-lg border border-canvas-border bg-white px-3 py-2 text-[11px] leading-snug text-ink-muted">
                      {modalResolvedWa.raw ? (
                        <span>
                          Nomor aktif saat pelanggan klik Chat WA:{" "}
                          <strong className="font-mono text-ink">
                            {modalResolvedWa.raw}
                          </strong>{" "}
                          (wa.me/{modalResolvedWa.normalized}) ·{" "}
                          {STORE_WHATSAPP_SOURCE_LABELS[modalResolvedWa.source]}
                        </span>
                      ) : (
                        <span>
                          Belum ada nomor WA seluler yang valid (telepon kabel
                          seperti 021-... dilewati). Isi nomor HP 08... di sini
                          atau di Profil Usaha.
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="store-payment-notes"
                      className="mb-1 block text-[11px] font-bold text-ink-muted"
                    >
                      Instruksi Pembayaran Transfer / QRIS (Tampil saat
                      Checkout)
                    </label>
                    <textarea
                      id="store-payment-notes"
                      rows={2}
                      value={storeOnlinePaymentNotes}
                      onChange={(e) =>
                        setStoreOnlinePaymentNotes(e.target.value)
                      }
                      placeholder="Contoh: Transfer BCA 1234567890 a.n. Toko Sumber Rezeki atau minta QRIS via WA"
                      className="w-full rounded-xl border border-canvas-border bg-white px-3 py-2 text-sm text-ink focus:border-pine"
                    />
                  </div>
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
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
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
                    {staffStoreId &&
                      !activeStores.some((s) => s.id === staffStoreId) &&
                      (() => {
                        const inactiveStore = stores.find(
                          (s) => s.id === staffStoreId,
                        );
                        return (
                          <option value={staffStoreId} disabled>
                            {inactiveStore
                              ? `[${inactiveStore.code}] ${inactiveStore.name} (Nonaktif - pilih cabang aktif)`
                              : "Cabang sebelumnya nonaktif - pilih cabang aktif"}
                          </option>
                        );
                      })()}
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

              {(staffRole === "OWNER" || staffRole === "ADMIN") && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-surface-muted/70 p-3.5">
                  <div>
                    <label
                      htmlFor="staff-supervisor-pin-input"
                      className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700"
                    >
                      <KeyRound
                        className="h-3.5 w-3.5 text-amber-700"
                        aria-hidden="true"
                      />
                      <span>
                        {editingStaff?.hasSupervisorPin
                          ? "Ganti PIN Supervisor (6 digit, kosongkan jika tetap)"
                          : "PIN Supervisor 6 Digit (opsional)"}
                      </span>
                    </label>
                    <input
                      id="staff-supervisor-pin-input"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      disabled={staffClearSupervisorPin}
                      value={staffSupervisorPin}
                      onChange={(e) =>
                        setStaffSupervisorPin(
                          e.target.value.replace(/\D/g, "").slice(0, 6),
                        )
                      }
                      placeholder="6 digit angka"
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm font-bold tracking-[0.35em] text-slate-900 focus:border-emerald-700 disabled:bg-slate-100"
                    />
                  </div>
                  {editingStaff?.hasSupervisorPin && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-red-700">
                      <input
                        type="checkbox"
                        checked={staffClearSupervisorPin}
                        onChange={(e) => {
                          setStaffClearSupervisorPin(e.target.checked);
                          if (e.target.checked) setStaffSupervisorPin("");
                        }}
                        className="h-4 w-4 rounded border-slate-300 accent-red-600"
                      />
                      Hapus PIN Supervisor akun ini
                    </label>
                  )}
                </div>
              )}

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

      {showQrModal && (
        <StorefrontQrModal
          tenantSlug={auth.tenant.slug}
          tenantName={tenantProfile?.name ?? auth.tenant.name}
          tagline={tenantProfile?.tagline ?? auth.tenant.tagline}
          city={tenantProfile?.city ?? null}
          activeOnlineStoreCount={
            stores.filter((s) => s.isActive && s.isOnlineEnabled).length
          }
          onClose={() => setShowQrModal(false)}
        />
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
