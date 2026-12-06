"use client";

import {
  ArrowLeftRight,
  BarChart3,
  Building2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  MonitorSmartphone,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
  Truck,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";
import { ChangePasswordModal } from "@/components/layout/ChangePasswordModal";
import {
  CommandPaletteModal,
  type CommandPaletteNavItem,
} from "@/components/layout/CommandPaletteModal";
import { clearAllHeldCarts } from "@/features/pos/held-carts";
import { offlineDb } from "@/features/sync/offline-db";
import type { VerifiedAuthContext } from "@/types/auth";
import type { TenantRole } from "@/types/enums";

interface WorkspaceShellProps {
  auth: VerifiedAuthContext;
  children: ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  managerOnly: boolean;
  hideForRoles?: TenantRole[];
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
    hideForRoles: ["STOCK_KEEPER"],
    group: "ops",
    highlight: true,
  },
  {
    href: "/orders",
    label: "Pesanan Online",
    icon: ShoppingBag,
    managerOnly: false,
    group: "ops",
  },
  {
    href: "/chat",
    label: "Chat Pelanggan",
    icon: MessageSquare,
    managerOnly: false,
    group: "ops",
  },
  {
    href: "/shifts",
    label: "Shift Kasir",
    icon: Wallet,
    managerOnly: false,
    hideForRoles: ["STOCK_KEEPER"],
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
    href: "/inventory/opname",
    label: "Stok Opname",
    icon: ClipboardCheck,
    managerOnly: false,
    hideForRoles: ["CASHIER"],
    group: "ops",
  },
  {
    href: "/transfers",
    label: "Transfer Cabang",
    icon: ArrowLeftRight,
    managerOnly: false,
    hideForRoles: ["CASHIER"],
    group: "ops",
  },
  {
    href: "/suppliers",
    label: "Pemasok",
    icon: Truck,
    managerOnly: false,
    hideForRoles: ["CASHIER"],
    group: "ops",
  },
  {
    href: "/purchases",
    label: "Pembelian (PO)",
    icon: FileText,
    managerOnly: false,
    hideForRoles: ["CASHIER"],
    group: "ops",
  },
  {
    href: "/customers",
    label: "Pelanggan",
    icon: Users,
    managerOnly: false,
    hideForRoles: ["STOCK_KEEPER"],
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
    href: "/promos",
    label: "Promo & Poin",
    icon: Tag,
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
    label: "Riwayat Aktivitas",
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
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [newOnlineOrderCount, setNewOnlineOrderCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const userInitials = useMemo(() => {
    const parts = auth.user.fullName
      .replace(/[^A-Za-z0-9\s]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "U";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [auth.user.fullName]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setAccountMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen]);

  // Polling gabungan ringan (1 request) untuk pesanan online baru & chat belum dibaca
  useEffect(() => {
    let active = true;
    async function pollStoreAlerts() {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch("/api/store/alerts-summary");
        if (!res.ok) return;
        const json = await res.json();
        if (active && json.success) {
          setNewOnlineOrderCount(Number(json.data?.newOnlineOrderCount ?? 0));
          setUnreadChatCount(Number(json.data?.unreadChatCount ?? 0));
        }
      } catch {
        // Abaikan saat sedang offline
      }
    }

    function handleVisibilityChange() {
      if (typeof document !== "undefined" && !document.hidden) {
        void pollStoreAlerts();
      }
    }

    void pollStoreAlerts();
    const timer = window.setInterval(pollStoreAlerts, 30000);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [auth.store.id]);

  // Otomatis ringkas sidebar saat membuka /pos agar ruang katalog & keranjang maksimal,
  // dan perluas kembali pada halaman manajemen lainnya.
  useEffect(() => {
    setCollapsed(isPosRoute);
  }, [isPosRoute]);

  // Shortcut global Ctrl+K / Cmd+K untuk Command Palette lompat cepat
  useEffect(() => {
    function onGlobalKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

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

  const visibleItems = useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) =>
          (!item.managerOnly || auth.canSwitchStore) &&
          (!item.hideForRoles || !item.hideForRoles.includes(auth.role)),
      ),
    [auth.canSwitchStore, auth.role],
  );
  const opsItems = visibleItems.filter((item) => item.group === "ops");
  const mgmtItems = visibleItems.filter((item) => item.group === "mgmt");

  const paletteNavItems = useMemo<CommandPaletteNavItem[]>(
    () =>
      visibleItems.map((item) => ({
        href: item.href,
        label: item.label,
        group: item.group === "ops" ? "Operasional" : "Manajemen",
        icon: item.icon,
      })),
    [visibleItems],
  );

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
    setSwitchError(null);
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
        return;
      }
      const json = await res.json().catch(() => null);
      setSwitchError(json?.message ?? "Gagal berpindah cabang.");
    } catch {
      setSwitchError("Gagal terhubung ke server saat berpindah cabang.");
    } finally {
      setSwitching(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {
        // Tetap bersihkan cache lokal dan arahkan ke login meski sedang offline
      }
      try {
        await offlineDb.clearLocalAuthCaches();
        clearAllHeldCarts();
        if (typeof window !== "undefined" && "caches" in window) {
          const cacheKeys = await window.caches.keys();
          await Promise.all(
            cacheKeys
              .filter((key) => key.startsWith("grosir-pos-shell-"))
              .map((key) => window.caches.delete(key)),
          );
        }
      } catch {
        // Jangan gagalkan logout jika browser storage diblokir
      }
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
        className={`group relative flex min-h-11 items-center rounded-xl text-xs font-bold transition focus-visible:outline-white ${
          isCompact ? "justify-center px-0" : "gap-3 px-3"
        } ${
          isActive
            ? "bg-canvas text-ink shadow-xs"
            : item.highlight
              ? "bg-copper text-white hover:bg-copper-hover"
              : "text-[#d8ede4] hover:bg-white/10 hover:text-white"
        }`}
      >
        {isActive && !isCompact && (
          <span
            aria-hidden="true"
            className="absolute top-2 bottom-2 left-1 w-1 rounded-full bg-copper"
          />
        )}
        <Icon
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 ${
            isActive
              ? "text-copper"
              : item.highlight
                ? "text-white"
                : "text-[#a9d5c4] group-hover:text-white"
          }`}
        />
        {!isCompact && (
          <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <span className="truncate">{item.label}</span>
            {item.href === "/orders" && newOnlineOrderCount > 0 && (
              <span className="shrink-0 rounded-md bg-copper px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                {newOnlineOrderCount}
              </span>
            )}
            {item.href === "/chat" && unreadChatCount > 0 && (
              <span className="shrink-0 rounded-md bg-copper px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                {unreadChatCount}
              </span>
            )}
          </span>
        )}
        {isCompact && item.href === "/orders" && newOnlineOrderCount > 0 && (
          <span
            aria-label={`${newOnlineOrderCount} pesanan online baru`}
            className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-copper px-1 font-mono text-[9px] font-extrabold text-white"
          >
            {newOnlineOrderCount}
          </span>
        )}
        {isCompact && item.href === "/chat" && unreadChatCount > 0 && (
          <span
            aria-label={`${unreadChatCount} chat belum dibaca`}
            className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-copper px-1 font-mono text-[9px] font-extrabold text-white"
          >
            {unreadChatCount}
          </span>
        )}
      </Link>
    );
  }

  return (
    <div className="flex min-h-screen overflow-x-clip bg-grosir-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Lompat ke konten utama
      </a>

      {/* Sidebar Desktop (Nusantara Ledger Deep Pine, Collapsible + Auto-Ringkas di /pos) */}
      <aside
        aria-label="Menu samping workspace"
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-pine-deep bg-pine text-white transition-[width] duration-200 md:flex print:hidden ${
          collapsed ? "w-18" : "w-60"
        }`}
      >
        {/* Identitas Brand */}
        <div
          className={`ledger-divider-dark flex h-15.25 items-center ${
            collapsed ? "justify-center px-2" : "px-4"
          }`}
        >
          <Link
            href="/dashboard"
            aria-label={collapsed ? "GrosirPOS Dashboard" : undefined}
            title={collapsed ? "GrosirPOS" : undefined}
            className="flex min-h-11 items-center gap-2.5 rounded-xl focus-visible:outline-white"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper text-white shadow-xs">
              <Store className="h-5 w-5" aria-hidden="true" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display text-base font-extrabold leading-tight tracking-tight text-white">
                  Grosir<span className="text-[#f3b699]">POS</span>
                </div>
                <div className="text-[11px] font-semibold text-[#d8ede4]">
                  Kasir &amp; Inventori
                </div>
              </div>
            )}
          </Link>
        </div>

        {/* Kartu Identitas Tenant (Saat Expanded) */}
        {!collapsed && (
          <div className="ledger-divider-dark px-3 py-3">
            <div className="rounded-xl border border-white/12 bg-pine-deep/75 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Building2
                  className="h-4 w-4 shrink-0 text-[#f3b699]"
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-extrabold text-white">
                  {auth.tenant.name}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px] font-semibold text-[#d8ede4]">
                  [{auth.store.code}] {auth.store.name}
                </span>
                <span className="shrink-0 rounded-md bg-white/12 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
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
              <div className="px-3 pb-1.5 text-[11px] font-bold text-[#a9d5c4]">
                Operasional
              </div>
            )}
            <div className="space-y-1">
              {opsItems.map((item) => renderSidebarLink(item))}
            </div>
          </div>

          {mgmtItems.length > 0 && (
            <div className="mt-4 border-t border-dashed border-white/18 pt-3">
              {!collapsed && (
                <div className="px-3 pb-1.5 text-[11px] font-bold text-[#a9d5c4]">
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
        <div className="border-t border-dashed border-white/18 p-2.5">
          <div
            title={`Kebijakan inventori: ${stockPolicyShort}`}
            className={`flex items-center rounded-xl bg-pine-deep/70 px-2.5 py-2 text-xs ${
              collapsed ? "justify-center" : "gap-2.5"
            }`}
          >
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-[#a9d5c4]"
              aria-hidden="true"
            />
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-[#a9d5c4]">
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

      {/* Area Kanan: Top Bar Hangat + Konten Utama */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-canvas-border bg-[#faf7f2] print:hidden">
          <div className="flex items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-4">
            {/* Kiri: Tombol Toggle Sidebar (Desktop) + Judul Halaman + Cari Cepat */}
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
                className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-canvas-border bg-white text-ink transition hover:border-pine hover:bg-surface-muted md:flex"
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-4.5 w-4.5" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-4.5 w-4.5" aria-hidden="true" />
                )}
              </button>

              <Link
                href="/dashboard"
                className="flex min-h-10 min-w-0 items-center gap-2 rounded-xl md:hidden"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pine text-white">
                  <Store className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-display truncate text-xs font-extrabold leading-tight text-ink">
                    {activeNavItem?.label ?? "GrosirPOS"}
                  </div>
                  <div className="truncate text-[10px] font-semibold text-ink-muted">
                    {auth.tenant.name}
                  </div>
                </div>
              </Link>

              <div className="hidden shrink-0 items-center gap-2 md:flex">
                <span className="font-display whitespace-nowrap text-sm font-extrabold text-ink">
                  {activeNavItem?.label ?? "Workspace"}
                </span>
              </div>

              {/* Tombol Command Palette Ctrl+K (selalu 1 baris, tidak pernah melipat) */}
              <button
                type="button"
                onClick={() => setShowCommandPalette(true)}
                aria-label="Cari menu atau cabang (Ctrl+K)"
                title="Cari menu atau cabang (Ctrl+K)"
                className="hidden h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-canvas-border bg-white px-2.5 text-xs font-semibold text-ink-muted transition hover:border-pine hover:text-ink lg:flex"
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-copper" aria-hidden="true" />
                <span className="hidden xl:inline">Cari</span>
                <kbd className="whitespace-nowrap rounded border border-canvas-border bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink">
                  Ctrl K
                </kbd>
              </button>
            </div>

            {/* Kanan: Pesanan Baru, Cabang, Status Terminal, & 1 Menu Akun */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {newOnlineOrderCount > 0 && (
                <Link
                  href="/orders"
                  title={`${newOnlineOrderCount} pesanan online baru menunggu konfirmasi`}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-copper px-2.5 text-xs font-extrabold text-white transition hover:bg-copper-hover sm:px-3"
                >
                  <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="font-mono">{newOnlineOrderCount}</span>
                  <span className="hidden xl:inline">Baru</span>
                </Link>
              )}

              <button
                type="button"
                onClick={() => setShowCommandPalette(true)}
                aria-label="Cari menu atau cabang"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-canvas-border bg-white text-ink transition hover:border-pine lg:hidden"
              >
                <Search className="h-4 w-4 text-copper" aria-hidden="true" />
              </button>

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
                className="h-10 max-w-36 rounded-xl border border-canvas-border bg-white px-2.5 text-xs font-bold text-ink transition focus:border-pine disabled:bg-surface-muted disabled:text-ink-muted sm:max-w-48 lg:max-w-56"
              >
                {auth.availableStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.code}] {s.name}
                  </option>
                ))}
              </select>

              <Link
                href="/devices"
                title={
                  auth.device
                    ? `Terminal aktif: ${auth.device.deviceCode} (${auth.device.deviceName})`
                    : "Klik untuk mengikat perangkat kasir"
                }
                className={`hidden h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition sm:flex ${
                  auth.device
                    ? "border-emerald-300 bg-pine-tint text-pine hover:bg-emerald-100"
                    : "border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    auth.device ? "bg-emerald-700" : "bg-amber-700"
                  }`}
                />
                <span className="font-mono">
                  {auth.device ? auth.device.deviceCode : "Belum Ikat"}
                </span>
              </Link>

              {/* Menu Profil Akun Terpadu (Ubah Sandi, Animasi Latar, Keluar) */}
              <div ref={accountMenuRef} className="relative hidden sm:block">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-label={`Menu akun ${auth.user.fullName}`}
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  className="flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-canvas-border bg-white pr-2.5 pl-1.5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pine font-mono text-[11px] font-extrabold text-white">
                    {userInitials}
                  </span>
                  <span className="hidden max-w-28 truncate xl:inline">
                    {auth.user.fullName}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform ${
                      accountMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-canvas-border bg-white shadow-xl"
                  >
                    <div className="border-b border-canvas-border bg-surface-muted/70 px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pine text-white">
                          <User className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold text-ink">
                            {auth.user.fullName}
                          </div>
                          <div className="truncate text-[11px] text-ink-muted">
                            {auth.user.email}
                          </div>
                        </div>
                      </div>
                      <span className="mt-2 inline-block rounded-md bg-pine px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
                        {auth.role}
                      </span>
                    </div>

                    <div className="space-y-1 p-2">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setShowChangePassword(true);
                        }}
                        className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-bold text-ink transition hover:bg-surface-muted"
                      >
                        <KeyRound
                          className="h-4 w-4 text-copper"
                          aria-hidden="true"
                        />
                        <span>Ubah Kata Sandi</span>
                      </button>

                      <div className="flex items-center justify-between gap-2 rounded-xl px-3 py-1.5">
                        <span className="text-xs font-bold text-ink">
                          Animasi Latar
                        </span>
                        <AmbientMotionToggle variant="light" compact />
                      </div>

                      <div className="my-1 border-t border-canvas-border" />

                      <button
                        type="button"
                        role="menuitem"
                        disabled={loggingOut}
                        onClick={() => {
                          setAccountMenuOpen(false);
                          void handleLogout();
                        }}
                        className="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        <LogOut className="h-4 w-4" aria-hidden="true" />
                        <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Konten Utama (Sisakan ruang bawah di HP agar tidak tertutup bottom nav) */}
        <div className="min-w-0 flex-1 pb-24 md:pb-0">
          {switchError && (
            <div
              role="alert"
              className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-800 sm:mx-4"
            >
              <span>{switchError}</span>
              <button
                type="button"
                onClick={() => setSwitchError(null)}
                aria-label="Tutup pesan gagal pindah cabang"
                className="rounded-md p-1 text-red-700 hover:bg-red-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {children}
        </div>
      </div>

      {/* Bottom Navigation Bar Khusus Mobile (< md) */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-canvas-border bg-[#faf7f2] pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(22,27,24,0.08)] md:hidden print:hidden"
      >
        <div className="grid grid-cols-5 gap-0.5 px-1.5 py-1">
          {(auth.role === "STOCK_KEEPER"
            ? ([
                { href: "/dashboard", label: "Beranda", icon: LayoutDashboard },
                { href: "/orders", label: "Pesanan", icon: ShoppingBag },
                { href: "/products", label: "Produk", icon: Package },
                {
                  href: "/devices",
                  label: "Perangkat",
                  icon: MonitorSmartphone,
                },
              ] as const)
            : ([
                { href: "/dashboard", label: "Beranda", icon: LayoutDashboard },
                { href: "/pos", label: "Kasir", icon: ShoppingCart },
                { href: "/products", label: "Produk", icon: Package },
                { href: "/shifts", label: "Shift", icon: Wallet },
              ] as const)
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
                    ? "bg-copper text-white"
                    : "text-ink active:bg-surface-muted"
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
                ? "bg-pine text-white"
                : "text-ink active:bg-surface-muted"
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
          className="fixed inset-0 z-40 flex flex-col justify-end bg-[#161b18]/60 md:hidden print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileMenuOpen(false);
              mobileMenuBtnRef.current?.focus();
            }
          }}
        >
          <div className="ledger-enter max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-white/15 bg-pine px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2
                id="mobile-menu-title"
                className="font-display text-base font-extrabold text-white"
              >
                Menu Aplikasi
              </h2>
              <div className="flex items-center gap-2">
                <AmbientMotionToggle variant="dark" compact />
                <button
                  type="button"
                  aria-label="Tutup menu aplikasi"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    mobileMenuBtnRef.current?.focus();
                  }}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/12 text-white hover:bg-white/20 focus-visible:outline-white"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-pine-deep/80 px-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="truncate font-extrabold text-white">
                  {auth.tenant.name}
                </div>
                <div className="truncate text-[#d8ede4]">
                  {auth.user.fullName} · {auth.role}
                </div>
              </div>
              <Link
                href="/devices"
                onClick={() => setMobileMenuOpen(false)}
                className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 font-mono text-xs font-bold focus-visible:outline-white ${
                  auth.device
                    ? "bg-canvas text-pine"
                    : "bg-amber-100 text-amber-950"
                }`}
              >
                {auth.device ? auth.device.deviceCode : "Ikat Terminal"}
              </Link>
            </div>

            <nav aria-label="Navigasi lengkap mobile" className="space-y-4">
              <div>
                <div className="mb-1.5 px-1 text-xs font-bold text-[#a9d5c4]">
                  Operasional
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {opsItems.map((item) => renderSidebarLink(item, true))}
                </div>
              </div>

              {mgmtItems.length > 0 && (
                <div className="border-t border-dashed border-white/18 pt-3">
                  <div className="mb-1.5 px-1 text-xs font-bold text-[#a9d5c4]">
                    Manajemen
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {mgmtItems.map((item) => renderSidebarLink(item, true))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 border-t border-dashed border-white/18 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowChangePassword(true);
                  }}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 text-xs font-bold text-white hover:bg-white/20 focus-visible:outline-white"
                >
                  <KeyRound
                    className="h-4 w-4 text-[#f3b699]"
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

      {showCommandPalette && (
        <CommandPaletteModal
          auth={auth}
          navItems={paletteNavItems}
          onClose={() => setShowCommandPalette(false)}
          onSwitchStore={handleStoreChange}
          onOpenPasswordModal={() => setShowChangePassword(true)}
        />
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
