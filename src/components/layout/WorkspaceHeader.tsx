"use client";

import {
  BarChart3,
  Building2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MonitorSmartphone,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { VerifiedAuthContext } from "@/types/auth";

interface WorkspaceHeaderProps {
  auth: VerifiedAuthContext;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, managerOnly: false },
  { href: "/pos", label: "Kasir (POS)", icon: ShoppingCart, managerOnly: false },
  { href: "/products", label: "Produk & Stok", icon: Package, managerOnly: false },
  { href: "/customers", label: "Pelanggan", icon: Users, managerOnly: false },
  { href: "/reports", label: "Laporan", icon: BarChart3, managerOnly: true },
  { href: "/devices", label: "Perangkat", icon: MonitorSmartphone, managerOnly: false },
  { href: "/audit-logs", label: "Audit Log", icon: ClipboardList, managerOnly: true },
  { href: "/settings", label: "Pengaturan", icon: Settings, managerOnly: true },
];

export function WorkspaceHeader({ auth }: WorkspaceHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        {/* Kiri: Brand & Navigasi Utama */}
        <div className="flex flex-wrap items-center gap-5">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-linear-to-br from-emerald-600 to-teal-700 text-white shadow-xs">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-extrabold leading-tight tracking-tight text-slate-900">
                Grosir<span className="text-emerald-600">POS</span>
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Retail &amp; Wholesale
              </div>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/80 p-1">
            {NAV_ITEMS.filter(
              (item) => !item.managerOnly || auth.canSwitchStore,
            ).map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition ${
                    isActive
                      ? "bg-white text-emerald-700 shadow-xs"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? "text-emerald-600" : "text-slate-500"
                    }`}
                  />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Kanan: Info Tenant, Outlet Switcher, Status Device & Logout */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 lg:flex">
            <Building2 className="h-4 w-4 text-slate-500" />
            <span className="text-xs font-bold text-slate-800">
              {auth.tenant.name}
            </span>
            <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
              {auth.role}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="store-switcher" className="sr-only">
              Pilih Outlet
            </label>
            <select
              id="store-switcher"
              value={auth.store.id}
              disabled={!auth.canSwitchStore || switching}
              onChange={(e) => handleStoreChange(e.target.value)}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 shadow-2xs transition focus:border-emerald-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600"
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
            className={`flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition ${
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
            {auth.device
              ? `Terminal: ${auth.device.deviceCode}`
              : "Pilih Perangkat"}
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            title="Keluar dari akun"
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
            <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
