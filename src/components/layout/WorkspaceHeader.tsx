"use client";

import {
  BarChart3,
  Building2,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorSmartphone,
  Package,
  Settings,
  ShoppingCart,
  Store,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ChangePasswordModal } from "@/components/layout/ChangePasswordModal";
import type { VerifiedAuthContext } from "@/types/auth";

interface WorkspaceHeaderProps {
  auth: VerifiedAuthContext;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  managerOnly: boolean;
  group: "ops" | "mgmt";
  highlight?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    managerOnly: false,
    group: "ops",
  },
  {
    href: "/pos",
    label: "Kasir (POS)",
    icon: ShoppingCart,
    managerOnly: false,
    group: "ops",
    highlight: true,
  },
  {
    href: "/shifts",
    label: "Shift Kasir",
    icon: Wallet,
    managerOnly: false,
    group: "ops",
  },
  {
    href: "/products",
    label: "Produk & Stok",
    icon: Package,
    managerOnly: false,
    group: "ops",
  },
  {
    href: "/customers",
    label: "Pelanggan",
    icon: Users,
    managerOnly: false,
    group: "ops",
  },
  {
    href: "/reports",
    label: "Laporan",
    icon: BarChart3,
    managerOnly: true,
    group: "mgmt",
  },
  {
    href: "/devices",
    label: "Perangkat",
    icon: MonitorSmartphone,
    managerOnly: false,
    group: "mgmt",
  },
  {
    href: "/audit-logs",
    label: "Audit Log",
    icon: ClipboardList,
    managerOnly: true,
    group: "mgmt",
  },
  {
    href: "/settings",
    label: "Pengaturan",
    icon: Settings,
    managerOnly: true,
    group: "mgmt",
  },
];

export function WorkspaceHeader({ auth }: WorkspaceHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.managerOnly || auth.canSwitchStore,
  );
  const opsItems = visibleItems.filter((item) => item.group === "ops");
  const mgmtItems = visibleItems.filter((item) => item.group === "mgmt");

  async function handleStoreChange(nextStoreId: string) {
    if (nextStoreId === auth.store.id) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/auth/switch-context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: auth.tenant.id,
          storeId: nextStoreId,
        }),
      });

      if (res.ok) {
        window.location.reload();
      }
    } finally {
      setSwitching(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  function renderNavLink(item: NavItem, mobile = false) {
    const Icon = item.icon;
    const isActive =
      pathname === item.href || pathname.startsWith(`${item.href}/`);

    if (mobile) {
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => setMobileMenuOpen(false)}
          className={`flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-bold transition ${
            isActive
              ? "bg-emerald-600 text-white shadow-xs"
              : item.highlight
                ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{item.label}</span>
        </Link>
      );
    }

    return (
      <Link
        key={item.href}
        href={item.href}
        className={`relative flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition ${
          isActive
            ? item.highlight
              ? "bg-emerald-600 text-white shadow-xs"
              : "bg-slate-900 text-white shadow-xs"
            : item.highlight
              ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <Icon
          className={`h-4 w-4 ${
            isActive
              ? "text-white"
              : item.highlight
                ? "text-emerald-600"
                : "text-slate-400"
          }`}
        />
        <span>{item.label}</span>
      </Link>
    );
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 shadow-2xs backdrop-blur-sm">
      {/* Baris 1: Identitas Toko, Konteks Outlet, Status Terminal & Akun */}
      <div className="border-b border-slate-100">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5">
          {/* Kiri: Brand & Info Tenant */}
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard"
              className="flex shrink-0 items-center gap-2.5"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-linear-to-br from-emerald-600 to-teal-700 text-white shadow-xs">
                <Store className="h-5 w-5" />
              </div>
              <div className="hidden sm:block">
                <div className="text-sm font-extrabold leading-tight tracking-tight text-slate-900">
                  Grosir<span className="text-emerald-600">POS</span>
                </div>
                <div className="text-[10px] font-semibold text-slate-500">
                  Retail &amp; Wholesale
                </div>
              </div>
            </Link>

            <div className="hidden h-6 w-px bg-slate-200 md:block" />

            <div className="hidden min-w-0 items-center gap-2 md:flex">
              <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate text-xs font-extrabold text-slate-800">
                {auth.tenant.name}
              </span>
              <span className="shrink-0 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                {auth.role}
              </span>
            </div>
          </div>

          {/* Kanan: Outlet Switcher, Terminal, User & Logout */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="store-switcher"
                className="hidden text-[11px] font-bold text-slate-500 lg:inline"
              >
                Cabang:
              </label>
              <select
                id="store-switcher"
                value={auth.store.id}
                disabled={!auth.canSwitchStore || switching}
                onChange={(e) => handleStoreChange(e.target.value)}
                title={
                  auth.canSwitchStore
                    ? "Pindah cabang aktif"
                    : "Cabang terkunci sesuai penugasan peran Anda"
                }
                className="min-h-9 max-w-44 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 transition focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600 sm:max-w-none"
              >
                {auth.availableStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.code}] {s.name}
                  </option>
                ))}
              </select>
            </div>

            <Link
              href="/devices"
              title={
                auth.device
                  ? `Terminal aktif: ${auth.device.deviceCode} (${auth.device.deviceName})`
                  : "Klik untuk mengikat perangkat kasir"
              }
              className={`hidden min-h-9 items-center gap-2 rounded-xl border px-3 text-xs font-bold transition sm:flex ${
                auth.device
                  ? "border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100"
                  : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  auth.device ? "bg-emerald-500" : "animate-pulse bg-amber-500"
                }`}
              />
              <span>
                {auth.device
                  ? `Terminal: ${auth.device.deviceCode}`
                  : "Belum Ikat Terminal"}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setShowChangePassword(true)}
              title="Ubah kata sandi akun Anda"
              className="hidden min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 sm:flex"
            >
              <User className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden max-w-28 truncate xl:inline">
                {auth.user.fullName}
              </span>
              <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Keluar dari akun"
              className="hidden min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 sm:flex"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
            </button>

            {/* Tombol Menu Mobile */}
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Tutup menu" : "Buka menu navigasi"}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Baris 2: Navigasi Desktop Terkelompok (Operasional | Manajemen) */}
      <div className="hidden md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 overflow-x-auto px-4 py-2">
          <nav
            aria-label="Navigasi utama"
            className="flex items-center gap-1.5"
          >
            <div className="flex items-center gap-1">
              {opsItems.map((item) => renderNavLink(item))}
            </div>

            {mgmtItems.length > 0 && (
              <>
                <div className="mx-2 h-5 w-px bg-slate-200" />
                <div className="flex items-center gap-1">
                  {mgmtItems.map((item) => renderNavLink(item))}
                </div>
              </>
            )}
          </nav>

          <div className="hidden shrink-0 text-[11px] font-medium text-slate-400 xl:block">
            {auth.tenant.stockPolicy === "STRICT_STOCK"
              ? "Stok Ketat"
              : "Stok Fleksibel"}
          </div>
        </div>
      </div>

      {/* Drawer Navigasi Mobile */}
      {mobileMenuOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
          <div className="mb-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
            <div>
              <div className="font-extrabold text-slate-900">
                {auth.tenant.name}
              </div>
              <div className="text-slate-500">
                {auth.user.fullName} • {auth.role}
              </div>
            </div>
            <Link
              href="/devices"
              onClick={() => setMobileMenuOpen(false)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                auth.device
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {auth.device ? auth.device.deviceCode : "Ikat Terminal"}
            </Link>
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1.5 px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Operasional Harian
              </div>
              <div className="grid gap-1">
                {opsItems.map((item) => renderNavLink(item, true))}
              </div>
            </div>

            {mgmtItems.length > 0 && (
              <div>
                <div className="mb-1.5 px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Manajemen &amp; Kontrol
                </div>
                <div className="grid gap-1">
                  {mgmtItems.map((item) => renderNavLink(item, true))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowChangePassword(true);
                }}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <KeyRound className="h-4 w-4 text-emerald-600" />
                <span>Ubah Sandi</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100"
              >
                <LogOut className="h-4 w-4" />
                <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
              </button>
            </div>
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
    </header>
  );
}
