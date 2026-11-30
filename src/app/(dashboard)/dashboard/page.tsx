import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  CheckCircle2,
  Circle,
  ClipboardList,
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

  const [
    totalProducts,
    shortageCount,
    activeDevicesCount,
    totalCustomers,
    totalStoreSales,
    todaySales,
  ] = await Promise.all([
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
    prisma.customer.count({
      where: { tenantId: auth.tenant.id, isActive: true },
    }),
    prisma.sale.count({
      where: {
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
        status: "COMPLETED",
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

  // Panduan Langkah Awal (otomatis tersembunyi setelah seluruh langkah dasar selesai)
  const setupSteps = [
    {
      done: Boolean(auth.device),
      title: "1. Ikat Perangkat Kasir di Browser Ini",
      desc: auth.device
        ? `Terhubung ke ${auth.device.deviceCode} (${auth.device.deviceName})`
        : "Wajib dilakukan agar transaksi POS bisa mencetak nomor struk resmi.",
      href: "/devices",
      cta: auth.device ? "Atur Perangkat" : "Ikat Sekarang",
    },
    {
      done: totalProducts > 0,
      title: "2. Tambahkan Produk & Harga Satuan",
      desc:
        totalProducts > 0
          ? `${totalProducts} produk aktif sudah siap dijual di kasir.`
          : "Masukkan barang eceran/grosir beserta stok awalnya.",
      href: "/products",
      cta: totalProducts > 0 ? "Kelola Produk" : "Tambah Produk",
    },
    {
      done: totalStoreSales > 0,
      title: "3. Lakukan Transaksi Pertama di Kasir",
      desc:
        totalStoreSales > 0
          ? `${totalStoreSales} transaksi selesai tercatat di cabang ini.`
          : "Coba jual barang, cetak struk thermal, atau uji mode offline.",
      href: "/pos",
      cta: "Buka Kasir (POS)",
    },
  ];
  const completedSteps = setupSteps.filter((s) => s.done).length;
  const showSetupGuide = completedSteps < setupSteps.length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <WorkspaceHeader auth={auth} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-7">
        {/* Hero Banner Ringkas & Fokus */}
        <section className="relative overflow-hidden rounded-2xl bg-linear-to-r from-slate-900 via-emerald-950 to-slate-900 p-6 text-white shadow-sm sm:p-7">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                <span>{auth.tenant.name}</span>
                <span>•</span>
                <span>Mode {auth.tenant.businessType}</span>
              </div>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Halo, {auth.user.fullName}
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Outlet aktif:{" "}
                <strong className="text-white">
                  [{auth.store.code}] {auth.store.name}
                </strong>
                . Pilih menu di atas atau langsung mulai melayani pembeli di
                kasir.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/pos"
                className="flex min-h-12 items-center gap-2 rounded-xl bg-emerald-500 px-6 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-emerald-400"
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
            </div>
          </div>
        </section>

        {/* Panduan Langkah Awal (muncul otomatis jika toko baru belum siap penuh) */}
        {showSetupGuide && (
          <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Panduan Cepat Persiapan Kasir ({completedSteps}/
                  {setupSteps.length} selesai)
                </h2>
                <p className="text-xs text-slate-500">
                  Ikuti 3 langkah singkat ini agar terminal kasir siap dipakai
                  melayani pembeli.
                </p>
              </div>
              <div className="h-2 w-36 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{
                    width: `${Math.round((completedSteps / setupSteps.length) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {setupSteps.map((step) => (
                <div
                  key={step.title}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    step.done
                      ? "border-emerald-200 bg-emerald-50/40"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <div>
                    <div className="flex items-start gap-2">
                      {step.done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <div className="text-xs font-extrabold text-slate-900">
                        {step.title}
                      </div>
                    </div>
                    <p className="mt-1.5 pl-6 text-xs leading-relaxed text-slate-600">
                      {step.desc}
                    </p>
                  </div>

                  <div className="mt-3 pl-6">
                    <Link
                      href={step.href}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-3 text-xs font-bold transition ${
                        step.done
                          ? "border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                    >
                      <span>{step.cta}</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Baris 1: 4 Statistik Operasional Cabang */}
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
                Katalog &amp; Pelanggan
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Package className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-extrabold text-slate-900">
              {totalProducts}{" "}
              <span className="text-sm font-bold text-slate-500">produk</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {totalCustomers} pelanggan terdaftar di {auth.tenant.name}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Stok Minus / Selisih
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
              className={`mt-3 text-2xl font-extrabold ${
                shortageCount > 0 ? "text-red-600" : "text-slate-900"
              }`}
            >
              {shortageCount}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {shortageCount > 0
                ? `Perlu penyesuaian stok di ${auth.store.code}`
                : "Semua saldo stok cabang aman"}
            </p>
          </div>

          <div
            className={`rounded-2xl border p-5 shadow-2xs ${
              auth.device
                ? "border-slate-200 bg-white"
                : "border-amber-300 bg-amber-50/50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Terminal Browser Ini
              </span>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <MonitorSmartphone className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 truncate text-lg font-extrabold text-slate-900">
              {auth.device ? auth.device.deviceCode : "Belum Terhubung"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {auth.device
                ? `${auth.device.deviceName} (${activeDevicesCount} aktif di cabang)`
                : "Klik Perangkat untuk mengikat terminal ini"}
            </p>
          </div>
        </section>

        {/* Baris 2: Akses Cepat Modul Manajemen & Info Konteks */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Store className="h-4 w-4 text-blue-600" />
              <span>Outlet &amp; Kebijakan Stok</span>
            </div>
            <div className="mt-2.5 text-base font-extrabold text-slate-900">
              [{auth.store.code}] {auth.store.name}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {policyLabel}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/customers"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Users className="h-3.5 w-3.5" />
                Pelanggan
              </Link>
              <Link
                href="/devices"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <MonitorSmartphone className="h-3.5 w-3.5" />
                Perangkat
              </Link>
            </div>
          </div>

          {auth.canSwitchStore ? (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <BarChart3 className="h-4 w-4 text-emerald-600" />
                  <span>Laporan &amp; Audit</span>
                </div>
                <div className="mt-2.5 text-base font-extrabold text-slate-900">
                  Analitik Omzet, Laba &amp; Aktivitas
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Pantau estimasi laba kotor, unduh laporan Excel (.xlsx), dan
                  periksa riwayat aktivitas tim.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href="/reports"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    Buka Laporan
                  </Link>
                  <Link
                    href="/audit-logs"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Audit Log
                  </Link>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <Settings className="h-4 w-4 text-slate-700" />
                  <span>Toko, Cabang &amp; Tim</span>
                </div>
                <div className="mt-2.5 text-base font-extrabold text-slate-900">
                  Peran Anda: {auth.role}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Kelola profil toko, tambah cabang baru, serta atur akun kasir
                  dan staf gudang.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href="/settings?tab=stores"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Store className="h-3.5 w-3.5" />
                    Cabang
                  </Link>
                  <Link
                    href="/settings?tab=staff"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Staf &amp; Peran
                  </Link>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs md:col-span-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>Hak Akses Akun ({auth.role})</span>
              </div>
              <div className="mt-2.5 text-base font-extrabold text-slate-900">
                Terkunci pada Cabang [{auth.store.code}] {auth.store.name}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Anda dapat fokus melayani operasional cabang sesuai peran Anda.
                Hubungi OWNER atau ADMIN apabila membutuhkan perubahan cabang
                atau pengaturan toko.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
