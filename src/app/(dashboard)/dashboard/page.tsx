import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  MonitorSmartphone,
  Package,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Users,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { prisma } from "@/infrastructure/database/prisma";
import { getVerifiedAuthContext } from "@/server/auth/guard";
import { saleRepository } from "@/server/repositories/sale.repository";

function formatRupiah(value: string): string {
  const num = Number(value);
  if (Number.isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export default async function DashboardPage() {
  const auth = await getVerifiedAuthContext();
  if (!auth) {
    redirect("/login?reason=expired");
  }

  const [totalProducts, shortageCount, activeDevicesCount, todaySales] =
    await Promise.all([
      prisma.product.count({
        where: { tenantId: auth.tenant.id, isActive: true },
      }),
      prisma.stockBalance.count({
        where: {
          tenantId: auth.tenant.id,
          storeId: auth.store.id,
          hasShortage: true,
        },
      }),
      prisma.device.count({
        where: {
          tenantId: auth.tenant.id,
          storeId: auth.store.id,
          isActive: true,
        },
      }),
      saleRepository.getDailySummary({
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
      }),
    ]);

  const policyLabel =
    auth.tenant.stockPolicy === "ALLOW_NEGATIVE_WITH_FLAG"
      ? "Izinkan Stok Minus (Dengan Peringatan)"
      : "Ketat (Tolak Jual Jika Stok Habis)";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <WorkspaceHeader auth={auth} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        {/* Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-linear-to-r from-slate-900 via-emerald-950 to-slate-900 p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                <span>{auth.tenant.name}</span>
                <span>•</span>
                <span>Mode {auth.tenant.businessType}</span>
              </div>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Selamat Datang, {auth.user.fullName}
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Anda sedang mengelola outlet{" "}
                <strong className="text-white">
                  [{auth.store.code}] {auth.store.name}
                </strong>
                . Kelola katalog barang multi-satuan dan siap-siapkan terminal
                kasir Anda.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/pos"
                className="flex min-h-12 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-emerald-400"
              >
                <ShoppingCart className="h-4 w-4" />
                <span>Buka Kasir (POS)</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/products"
                className="flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-bold text-white transition hover:bg-white/20"
              >
                <Package className="h-4 w-4" />
                <span>Produk &amp; Stok</span>
              </Link>
              <Link
                href="/customers"
                className="flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-bold text-white transition hover:bg-white/20"
              >
                <Users className="h-4 w-4" />
                <span>Pelanggan</span>
              </Link>
              <Link
                href="/devices"
                className="flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-bold text-white transition hover:bg-white/20"
              >
                <MonitorSmartphone className="h-4 w-4" />
                <span>Perangkat</span>
              </Link>
              {auth.canSwitchStore && (
                <>
                  <Link
                    href="/reports"
                    className="flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-bold text-white transition hover:bg-white/20"
                  >
                    <BarChart3 className="h-4 w-4" />
                    <span>Laporan</span>
                  </Link>
                  <Link
                    href="/settings"
                    className="flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-bold text-white transition hover:bg-white/20"
                  >
                    <Settings className="h-4 w-4" />
                    <span>Cabang &amp; Staf</span>
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Baris 1: Statistik Operasional Cabang */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Omzet Hari Ini
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Banknote className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-emerald-700">
              {formatRupiah(todaySales.grossRevenue)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {todaySales.completedTransactions} transaksi selesai hari ini di{" "}
              {auth.store.code}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Total Katalog Produk
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Package className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-extrabold text-slate-900">
              {totalProducts}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Barang aktif terdaftar pada {auth.tenant.name}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Selisih / Stok Minus
              </span>
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  shortageCount > 0
                    ? "bg-red-50 text-red-600"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <div
              className={`mt-3 text-3xl font-extrabold ${
                shortageCount > 0 ? "text-red-600" : "text-slate-900"
              }`}
            >
              {shortageCount}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Produk membutuhkan penyesuaian stok di {auth.store.code}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Terminal Kasir Outlet
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <MonitorSmartphone className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-extrabold text-slate-900">
              {activeDevicesCount}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Perangkat aktif terdaftar di [{auth.store.code}] {auth.store.name}
            </p>
          </div>
        </section>

        {/* Baris 2: Detail Konteks Sesi & Keamanan */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Peran &amp; Hak Akses</span>
            </div>
            <div className="mt-2.5 text-lg font-extrabold text-slate-900">
              {auth.role}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {auth.canSwitchStore
                ? "Memiliki akses penuh lintas seluruh cabang dan pengaturan perangkat."
                : "Akses terkunci khusus pada cabang tugas Anda."}
            </p>
            {auth.canSwitchStore && (
              <div className="mt-3">
                <Link
                  href="/audit-logs"
                  className="inline-flex min-h-9 items-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  Lihat Audit Log
                </Link>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Store className="h-4 w-4 text-blue-600" />
              <span>Outlet Aktif</span>
            </div>
            <div className="mt-2.5 text-lg font-extrabold text-slate-900">
              [{auth.store.code}] {auth.store.name}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Kebijakan Stok: {policyLabel}
            </p>
          </div>

          <div
            className={`rounded-2xl border p-5 shadow-2xs ${
              auth.device
                ? "border-emerald-200 bg-emerald-50/40"
                : "border-amber-200 bg-amber-50/50"
            }`}
          >
            <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <MonitorSmartphone className="h-4 w-4 text-slate-800" />
              <span>Status Terminal Browser Ini</span>
            </div>
            <div className="mt-2.5 text-lg font-extrabold text-slate-900">
              {auth.device
                ? `${auth.device.deviceCode} — ${auth.device.deviceName}`
                : "Belum Terhubung"}
            </div>
            <div className="mt-3">
              <Link
                href="/devices"
                className={`inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold transition ${
                  auth.device
                    ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                    : "bg-amber-600 text-white hover:bg-amber-700"
                }`}
              >
                {auth.device ? "Ganti Perangkat" : "Ikat Perangkat Sekarang"}
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
