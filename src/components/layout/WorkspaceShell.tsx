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
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChangePasswordModal } from "@/components/layout/ChangePasswordModal";
import type { VerifiedAuthContext } from "@/types/auth";

interface WorkspaceShellProps {
  auth: VerifiedAuthContext;
  children: ReactNode;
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

export function WorkspaceShell({ auth, children }: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const mobileMenuBtnRef = useRef<HTMLButtonElement>(null);

  const isPosRoute = pathname === "/pos" || pathname.startsWith("/pos/");
  const [collapsed, setCollapsed] = useState(isPosRoute);
  const [switching, setSwitching] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);

  // Otomatis ringkas sidebar saat membuka /pos agar ruang katalog & keranjang maksimal,
  // dan perluas kembali pada halaman manajemen lainnya.
  useEffect(() => {
    setCollapsed(isPosRoute);
  }, [isPosRoute]);

  // Tutup drawer mobile dengan tombol Escape dan kembalikan fokus ke tombol pemicu
  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        mobileMenuBtnRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.managerOnly || auth.canSwitchStore,
  );
  const opsItems = visibleItems.filter((item) => item.group === "ops");
  const mgmtItems = visibleItems.filter((item) => item.group === "mgmt");

  const activeNavItem = visibleItems.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  const stockPolicyShort =
    auth.tenant.stockPolicy === "STRICT_STOCK"
      ? "Stok Ketat"
      : "Stok Fleksibel";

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

  function renderSidebarLink(item: NavItem, mobile = false) {
    const Icon = item.icon;
    const isActive =
      pathname === item.href || pathname.startsWith(`${item.href}/`);
    const isCompact = !mobile && collapsed;

    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive ? "page" : undefined}
        aria-label={isCompact ? item.label : undefined}
        title={isCompact ? item.label : undefined}
        onClick={() => {
          if (mobile) setMobileMenuOpen(false);
        }}
        className={`flex min-h-11 items-center rounded-xl text-xs font-bold transition focus-visible:outline-white ${
          isCompact ? "justify-center px-0" : "gap-3 px-3"
        } ${
          isActive
            ? "bg-white text-emerald-950 shadow-xs"
            : item.highlight
              ? "bg-emerald-700 text-white ring-1 ring-emerald-500/50 hover:bg-emerald-800"
              : "text-emerald-50 hover:bg-emerald-800 hover:text-white"
        }`}
      >
        <Icon
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 ${
            isActive
              ? "text-emerald-700"
              : item.highlight
                ? "text-emerald-100"
                : "text-emerald-200"
          }`}
        />
        {!isCompact && <span className="truncate">{item.label}</span>}
      </Link>
    );
  }

  return (
    <div className="flex min-h-screen overflow-x-clip bg-canvas text-slate-900">
      <a href="#main-content" className="skip-link">
        Lompat ke konten utama
      </a>

      {/* Sidebar Desktop (Deep Forest Emerald, Collapsible + Auto-Ringkas di /pos) */}
      <aside
        aria-label="Menu samping workspace"
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-emerald-950/30 bg-emerald-900 text-white transition-[width] duration-200 md:flex print:hidden ${
          collapsed ? "w-18" : "w-60"
        }`}
      >
        {/* Identitas Brand */}
        <div
          className={`flex h-15.25 items-center border-b border-emerald-800/80 ${
            collapsed ? "justify-center px-2" : "px-4"
          }`}
        >
          <Link
            href="/dashboard"
            aria-label={collapsed ? "GrosirPOS Dashboard" : undefined}
            title={collapsed ? "GrosirPOS" : undefined}
            className="flex min-h-11 items-center gap-2.5 rounded-xl focus-visible:outline-white"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white ring-1 ring-white/20">
              <Store className="h-5 w-5" aria-hidden="true" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-extrabold leading-tight tracking-tight text-white">
                  Grosir<span className="text-emerald-200">POS</span>
                </div>
                <div className="text-[11px] font-semibold text-emerald-100">
                  Retail &amp; Wholesale
                </div>
              </div>
            )}
          </Link>
        </div>

        {/* Kartu Identitas Tenant (Saat Expanded) */}
        {!collapsed && (
          <div className="border-b border-emerald-800/80 px-3 py-3">
            <div className="rounded-xl border border-emerald-800 bg-emerald-950/45 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Building2
                  className="h-4 w-4 shrink-0 text-emerald-200"
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-extrabold text-white">
                  {auth.tenant.name}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-semibold text-emerald-100">
                  [{auth.store.code}] {auth.store.name}
                </span>
                <span className="shrink-0 rounded-md bg-emerald-800 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-100">
                  {auth.role}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Daftar Menu Vertikal */}
        <nav
          aria-label="Navigasi utama"
          className="flex-1 overflow-y-auto px-2.5 py-3"
        >
          <div>
            {!collapsed && (
              <div className="px-3 pb-1.5 text-[11px] font-bold text-emerald-200">
                Operasional
              </div>
            )}
            <div className="space-y-1">
              {opsItems.map((item) => renderSidebarLink(item))}
            </div>
          </div>

          {mgmtItems.length > 0 && (
            <div className="mt-4 border-t border-emerald-800/80 pt-3">
              {!collapsed && (
                <div className="px-3 pb-1.5 text-[11px] font-bold text-emerald-200">
                  Manajemen
                </div>
              )}
              <div className="space-y-1">
                {mgmtItems.map((item) => renderSidebarLink(item))}
              </div>
            </div>
          )}
        </nav>

        {/* Footer Kebijakan Stok */}
        <div className="border-t border-emerald-800/80 p-2.5">
          <div
            title={`Kebijakan inventori: ${stockPolicyShort}`}
            className={`flex items-center rounded-xl bg-emerald-950/40 px-2.5 py-2 text-xs ${
              collapsed ? "justify-center" : "gap-2.5"
            }`}
          >
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-emerald-200"
              aria-hidden="true"
            />
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-emerald-200">
                  Kebijakan Inventori
                </div>
                <div className="truncate text-xs font-extrabold text-white">
                  {stockPolicyShort}
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Area Kanan: Top Bar 1 Baris Ramping + Konten Utama */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-canvas-border bg-surface-muted shadow-2xs print:hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-4">
            {/* Kiri: Tombol Toggle Sidebar (Desktop) + Identitas & Judul Halaman */}
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setCollapsed((prev) => !prev)}
                aria-expanded={!collapsed}
                aria-label={
                  collapsed ? "Perluas menu samping" : "Ringkas menu samping"
                }
                title={
                  collapsed ? "Perluas menu samping" : "Ringkas menu samping"
                }
                className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-canvas-border bg-white text-slate-800 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 md:flex"
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              <Link
                href="/dashboard"
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl md:hidden"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-800 text-white">
                  <Store className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-extrabold leading-tight text-slate-900">
                    {activeNavItem?.label ?? "GrosirPOS"}
                  </div>
                  <div className="truncate text-[10px] font-semibold text-slate-600">
                    {auth.tenant.name}
                  </div>
                </div>
              </Link>

              <div className="hidden min-w-0 items-center gap-2 md:flex">
                <span className="truncate text-sm font-extrabold text-slate-900">
                  {activeNavItem?.label ?? "Workspace"}
                </span>
                {isPosRoute && collapsed && (
                  <span className="hidden rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900 lg:inline">
                    Mode Fokus Kasir
                  </span>
                )}
              </div>
            </div>

            {/* Kanan: Cabang, Terminal, Akun & Keluar */}
            <div className="flex shrink-0 items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="store-switcher"
                  className="hidden text-xs font-bold text-slate-700 lg:inline"
                >
                  Cabang:
                </label>
                <select
                  id="store-switcher"
                  aria-label="Pilih cabang aktif"
                  value={auth.store.id}
                  disabled={!auth.canSwitchStore || switching}
                  onChange={(e) => handleStoreChange(e.target.value)}
                  title={
                    auth.canSwitchStore
                      ? "Pindah cabang aktif"
                      : "Cabang terkunci sesuai penugasan peran Anda"
                  }
                  className="min-h-11 max-w-36 rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-900 transition focus:border-emerald-700 disabled:bg-slate-100 disabled:text-slate-600 sm:max-w-none sm:px-2.5"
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
                className={`hidden min-h-11 items-center gap-2 rounded-xl border px-3 text-xs font-bold transition sm:flex ${
                  auth.device
                    ? "border-emerald-300 bg-emerald-100/80 text-emerald-900 hover:bg-emerald-100"
                    : "border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    auth.device ? "bg-emerald-700" : "bg-amber-700"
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
                aria-label={`Ubah kata sandi akun ${auth.user.fullName}`}
                title="Ubah kata sandi akun Anda"
                className="hidden min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 sm:flex"
              >
                <User
                  className="h-3.5 w-3.5 text-slate-600"
                  aria-hidden="true"
                />
                <span className="hidden max-w-28 truncate xl:inline">
                  {auth.user.fullName}
                </span>
                <KeyRound
                  className="h-3.5 w-3.5 text-emerald-700"
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                title="Keluar dari akun"
                className="hidden min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 sm:flex"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Konten Utama (Sisakan ruang bawah di HP agar tidak tertutup bottom nav) */}
        <div className="min-w-0 flex-1 pb-24 md:pb-0">{children}</div>
      </div>

      {/* Bottom Navigation Bar Khusus Mobile (< md) */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-canvas-border bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] md:hidden print:hidden"
      >
        <div className="grid grid-cols-5 gap-0.5 px-1.5 py-1">
          {(
            [
              { href: "/dashboard", label: "Beranda", icon: LayoutDashboard },
              { href: "/pos", label: "Kasir", icon: ShoppingCart },
              { href: "/products", label: "Produk", icon: Package },
              { href: "/shifts", label: "Shift", icon: Wallet },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive =
              pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold transition ${
                  isActive
                    ? "bg-emerald-700 text-white"
                    : "text-slate-700 active:bg-surface-muted"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </Link>
            );
          })}

          <button
            ref={mobileMenuBtnRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold transition ${
              mobileMenuOpen
                ? "bg-slate-900 text-white"
                : "text-slate-700 active:bg-surface-muted"
            }`}
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>Menu</span>
          </button>
        </div>
      </nav>

      {/* Sheet Menu Lengkap Khusus Mobile */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-menu-title"
          id="mobile-nav-drawer"
          className="fixed inset-0 z-40 flex flex-col justify-end bg-slate-950/60 md:hidden print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileMenuOpen(false);
              mobileMenuBtnRef.current?.focus();
            }
          }}
        >
          <div className="max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-emerald-800 bg-emerald-900 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2
                id="mobile-menu-title"
                className="text-sm font-extrabold text-white"
              >
                Menu Aplikasi
              </h2>
              <button
                type="button"
                aria-label="Tutup menu aplikasi"
                onClick={() => {
                  setMobileMenuOpen(false);
                  mobileMenuBtnRef.current?.focus();
                }}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-800 text-white hover:bg-emerald-700 focus-visible:outline-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-800 bg-emerald-950/50 px-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="truncate font-extrabold text-white">
                  {auth.tenant.name}
                </div>
                <div className="truncate text-emerald-100">
                  {auth.user.fullName} • {auth.role}
                </div>
              </div>
              <Link
                href="/devices"
                onClick={() => setMobileMenuOpen(false)}
                className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-xs font-bold focus-visible:outline-white ${
                  auth.device
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-amber-100 text-amber-950"
                }`}
              >
                {auth.device ? auth.device.deviceCode : "Ikat Terminal"}
              </Link>
            </div>

            <nav aria-label="Navigasi lengkap mobile" className="space-y-4">
              <div>
                <div className="mb-1.5 px-1 text-xs font-bold text-emerald-200">
                  Operasional
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {opsItems.map((item) => renderSidebarLink(item, true))}
                </div>
              </div>

              {mgmtItems.length > 0 && (
                <div className="border-t border-emerald-800 pt-3">
                  <div className="mb-1.5 px-1 text-xs font-bold text-emerald-200">
                    Manajemen
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {mgmtItems.map((item) => renderSidebarLink(item, true))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 border-t border-emerald-800 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowChangePassword(true);
                  }}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-800 text-xs font-bold text-white hover:bg-emerald-700 focus-visible:outline-white"
                >
                  <KeyRound
                    className="h-4 w-4 text-emerald-200"
                    aria-hidden="true"
                  />
                  <span>Ubah Sandi</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-red-400/50 bg-red-700 text-xs font-bold text-white hover:bg-red-800 focus-visible:outline-white"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
                </button>
              </div>
            </nav>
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
    </div>
  );
}
