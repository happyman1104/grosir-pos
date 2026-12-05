import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Circle,
  ClipboardList,
  MonitorSmartphone,
  Package,
  ShieldCheck,
  ShoppingCart,
  Store,
  Users,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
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

  const isStockKeeper = auth.role === "STOCK_KEEPER";
  const canViewFinancialSummary = !isStockKeeper;

  const [
    totalProducts,
    shortageCount,
    activeDevicesCount,
    totalCustomers,
    totalStoreSales,
    todaySales,
    activeShift,
  ] = await Promise.all([
    prisma.product.count({
      where: { tenantId: auth.tenant.id, isActive: true },
    }),
    prisma.stockBalance.count({
      where: {
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
        hasShortage: true,
        product: { isActive: true },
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
    canViewFinancialSummary
      ? prisma.sale.count({
          where: {
            tenantId: auth.tenant.id,
            storeId: auth.store.id,
            status: { in: ["COMPLETED", "PARTIAL_RETURN"] },
          },
        })
      : Promise.resolve(0),
    canViewFinancialSummary
      ? saleRepository.getDailySummary({
          tenantId: auth.tenant.id,
          storeId: auth.store.id,
        })
      : Promise.resolve(null),
    canViewFinancialSummary
      ? prisma.cashierShift.findFirst({
          where: {
            tenantId: auth.tenant.id,
            storeId: auth.store.id,
            status: "OPEN",
          },
          orderBy: { openedAt: "desc" },
          select: {
            id: true,
            shiftNumber: true,
            openingCash: true,
            openedByUser: { select: { fullName: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  const policyLabel =
    auth.tenant.stockPolicy === "ALLOW_NEGATIVE_WITH_FLAG"
      ? "Izinkan Stok Minus (Dengan Peringatan)"
      : "Ketat (Tolak Jual Jika Stok Habis)";

  // Daftar persiapan toko baru (otomatis hilang saat seluruh prasyarat operasional selesai)
  const setupSteps = [
    {
      done: Boolean(auth.device),
      title: "Ikat Perangkat Kasir di Browser Ini",
      desc: auth.device
        ? `Terhubung ke ${auth.device.deviceCode} (${auth.device.deviceName})`
        : "Wajib dilakukan agar transaksi POS mencetak nomor struk resmi.",
      href: "/devices",
      cta: auth.device ? "Atur Perangkat" : "Ikat Perangkat",
    },
    {
      done: totalProducts > 0,
      title: "Tambahkan Produk & Harga Satuan",
      desc:
        totalProducts > 0
          ? `${totalProducts} produk aktif siap dijual di kasir.`
          : "Masukkan barang eceran atau grosir beserta stok awalnya.",
      href: "/products",
      cta: totalProducts > 0 ? "Kelola Produk" : "Tambah Produk",
    },
    {
      done: totalStoreSales > 0,
      title: "Catat Transaksi Pertama di Kasir",
      desc:
        totalStoreSales > 0
          ? `${totalStoreSales} transaksi tercatat di cabang ini.`
          : "Uji penjualan, cetak struk thermal, atau simpan transaksi offline.",
      href: "/pos",
      cta: "Buka Kasir (POS)",
    },
  ];
  const completedSteps = setupSteps.filter((s) => s.done).length;
  const showSetupGuide =
    canViewFinancialSummary && completedSteps < setupSteps.length;

  return (
    <WorkspaceShell auth={auth}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 sm:py-6"
      >
        {/* Bagian 1: Editorial Header Langsung di Atas Warm Paper (Tanpa Kotak Seragam) */}
        <section className="ledger-divider flex flex-col justify-between gap-4 pb-4 sm:flex-row sm:items-end sm:pb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold text-copper-ink">
              <span>[{auth.store.code}] {auth.store.name}</span>
              <span aria-hidden="true">·</span>
              <span>{auth.tenant.businessType}</span>
            </div>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Halo, {auth.user.fullName}
            </h1>
            <p className="mt-1 text-xs text-ink-muted sm:text-sm">
              Ringkasan operasional harian &amp; kebijakan{" "}
              <strong className="text-ink">{policyLabel}</strong>.
            </p>
          </div>

          <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            {canViewFinancialSummary ? (
              <>
                <Link
                  href="/pos"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-copper px-4 text-xs font-extrabold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] sm:px-5 sm:text-sm"
                >
                  <ShoppingCart
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Buka Kasir</span>
                </Link>
                <Link
                  href="/products"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted sm:px-4 sm:text-sm"
                >
                  <Package
                    className="h-4 w-4 shrink-0 text-pine"
                    aria-hidden="true"
                  />
                  <span>Produk &amp; Stok</span>
                </Link>
              </>
            ) : (
              <Link
                href="/products"
                className="col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-copper px-5 text-xs font-extrabold text-white shadow-xs transition hover:bg-copper-hover active:scale-[0.99] sm:col-span-1 sm:text-sm"
              >
                <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Kelola Produk &amp; Stok</span>
              </Link>
            )}
          </div>
        </section>

        {/* Bagian 2: Panel Fokus Gelap Deep Pine (7/12) + Daftar Status Operasional (5/12) */}
        <section className="grid gap-4 sm:gap-5 lg:grid-cols-12">
          {/* Kolom Kiri (7/12): Panel Fokus Gelap Nusantara Ledger + Atmosfer Toko */}
          <div className="ledger-enter relative flex flex-col justify-between overflow-hidden rounded-2xl bg-pine p-5 text-white shadow-sm sm:p-6 lg:col-span-7">
            <Image
              src="/images/grosir-ledger-bg.jpg"
              alt=""
              width={1408}
              height={768}
              priority
              sizes="(min-width: 1024px) 58vw, 100vw"
              className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0b3b2e]/95 via-[#0b3b2e]/88 to-[#0b3b2e]/74"
            />
            {canViewFinancialSummary && todaySales ? (
              <>
                <div className="relative z-10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#d8ede4]">
                      Omzet Bersih Hari Ini ({auth.store.code})
                    </h2>
                    <span className="rounded-lg bg-white/12 px-2.5 py-1 font-mono text-xs font-bold text-white">
                      {todaySales.completedTransactions} struk selesai
                      {todaySales.voidedTransactions > 0
                        ? ` · ${todaySales.voidedTransactions} void`
                        : ""}
                    </span>
                  </div>

                  <div className="font-display mt-3 text-3xl font-extrabold tabular-nums tracking-tight text-white sm:text-4xl lg:text-[2.75rem]">
                    {formatRupiah(todaySales.grossRevenue)}
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3 border-t border-dashed border-white/20 pt-4">
                    <div>
                      <div className="text-xs font-semibold text-[#a9d5c4]">
                        Tunai Masuk (Bersih)
                      </div>
                      <div className="mt-1 text-lg font-extrabold tabular-nums text-white">
                        {formatRupiah(todaySales.cashReceived)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#a9d5c4]">
                        QRIS &amp; Transfer
                      </div>
                      <div className="mt-1 text-lg font-extrabold tabular-nums text-white">
                        {formatRupiah(todaySales.nonCashReceived)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Strip Status Shift Kasir */}
                <div
                  className={`relative z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                    activeShift
                      ? "border-white/15 bg-pine-deep/80 text-white"
                      : "border-amber-300/60 bg-amber-50 text-amber-950"
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-xs">
                    <Wallet
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 ${
                        activeShift ? "text-[#f3b699]" : "text-amber-800"
                      }`}
                    />
                    {activeShift ? (
                      <div>
                        <strong className="font-mono">
                          Shift Aktif: {activeShift.shiftNumber}
                        </strong>{" "}
                        <span className="text-[#d8ede4]">
                          (Kasir: {activeShift.openedByUser.fullName}, modal
                          awal{" "}
                          {formatRupiah(activeShift.openingCash.toFixed(2))})
                        </span>
                      </div>
                    ) : (
                      <div>
                        <strong>Shift kasir belum dibuka.</strong> Buka shift
                        dulu agar setoran laci harian cocok.
                      </div>
                    )}
                  </div>
                  <Link
                    href="/shifts"
                    className={`inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-xs font-bold transition sm:w-auto ${
                      activeShift
                        ? "bg-white text-pine hover:bg-canvas"
                        : "bg-copper text-white hover:bg-copper-hover"
                    }`}
                  >
                    {activeShift ? "Kelola Shift" : "Buka Shift"}
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="relative z-10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#d8ede4]">
                      Ringkasan Gudang &amp; Persediaan ({auth.store.code})
                    </h2>
                    <span className="rounded-lg bg-white/12 px-2.5 py-1 font-mono text-xs font-bold text-white">
                      {auth.role}
                    </span>
                  </div>

                  <div className="font-display mt-3 text-3xl font-extrabold tabular-nums tracking-tight text-white sm:text-4xl lg:text-[2.75rem]">
                    {totalProducts} Produk Aktif
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3 border-t border-dashed border-white/20 pt-4">
                    <div>
                      <div className="text-xs font-semibold text-[#a9d5c4]">
                        Produk Stok Minus
                      </div>
                      <div className="mt-1 text-lg font-extrabold tabular-nums text-white">
                        {shortageCount} produk
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#a9d5c4]">
                        Terminal Aktif Cabang
                      </div>
                      <div className="mt-1 text-lg font-extrabold tabular-nums text-white">
                        {activeDevicesCount} perangkat
                      </div>
                    </div>
                  </div>
                </div>

                <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-pine-deep/80 px-4 py-3 text-white">
                  <div className="flex items-center gap-2.5 text-xs">
                    <Package
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-[#f3b699]"
                    />
                    <div>
                      <strong className="font-mono">
                        Kontrol Persediaan Cabang
                      </strong>{" "}
                      <span className="text-[#d8ede4]">
                        Catat barang masuk, penyesuaian opname, dan pantau kartu
                        stok harian.
                      </span>
                    </div>
                  </div>
                  <Link
                    href="/products"
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-white px-4 text-xs font-bold text-pine transition hover:bg-canvas sm:w-auto"
                  >
                    Buka Katalog &amp; Stok
                  </Link>
                </div>
              </>
            )}
          </div>

          {/* Kolom Kanan (5/12): Status Tindakan Operasional (Garis Nota Dashed) */}
          <div className="divide-y divide-dashed divide-[#dcd4c3] overflow-hidden rounded-2xl border border-canvas-border bg-white lg:col-span-5">
            {/* Baris 1: Kondisi Stok */}
            <div className="flex flex-col items-stretch justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    shortageCount > 0
                      ? "bg-red-50 text-red-700"
                      : "bg-surface-muted text-pine"
                  }`}
                >
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink-muted">
                    Kondisi Stok ({auth.store.code})
                  </div>
                  <div
                    className={`mt-0.5 text-base font-extrabold tabular-nums ${
                      shortageCount > 0 ? "text-red-700" : "text-ink"
                    }`}
                  >
                    {shortageCount > 0
                      ? `${shortageCount} produk stok minus`
                      : `${totalProducts} produk aktif aman`}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {shortageCount > 0
                      ? "Segera lakukan penyesuaian atau input kulakan."
                      : "Tidak ada saldo stok negatif pada cabang ini."}
                  </p>
                </div>
              </div>
              <Link
                href="/products"
                className={`inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-xl px-3.5 text-xs font-bold transition sm:w-auto ${
                  shortageCount > 0
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "border border-canvas-border bg-white text-ink hover:border-pine hover:bg-surface-muted"
                }`}
              >
                {shortageCount > 0 ? "Perbaiki" : "Lihat Stok"}
              </Link>
            </div>

            {/* Baris 2: Terminal Kasir Browser Ini */}
            <div
              className={`flex flex-col items-stretch justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5 ${
                auth.device ? "bg-white" : "bg-amber-50/60"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    auth.device
                      ? "bg-pine-tint text-pine"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  <MonitorSmartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink-muted">
                    Terminal Browser Ini
                  </div>
                  <div className="mt-0.5 truncate font-mono text-base font-extrabold text-ink">
                    {auth.device ? auth.device.deviceCode : "Belum Terhubung"}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {auth.device
                      ? `${auth.device.deviceName} (${activeDevicesCount} aktif di cabang)`
                      : "Ikat terminal agar struk kasir tercatat resmi."}
                  </p>
                </div>
              </div>
              <Link
                href="/devices"
                className={`inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-xl px-3.5 text-xs font-bold transition sm:w-auto ${
                  auth.device
                    ? "border border-canvas-border bg-white text-ink hover:border-pine hover:bg-surface-muted"
                    : "bg-copper text-white hover:bg-copper-hover"
                }`}
              >
                {auth.device ? "Atur" : "Ikat"}
              </Link>
            </div>

            {/* Baris 3: Pelanggan Terdaftar */}
            <div className="flex flex-col items-stretch justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-pine">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink-muted">
                    Direktori Pelanggan
                  </div>
                  <div className="mt-0.5 text-base font-extrabold tabular-nums text-ink">
                    {totalCustomers} pelanggan terdaftar
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Data warung &amp; member untuk cetak struk dan kontak WA.
                  </p>
                </div>
              </div>
              <Link
                href="/customers"
                className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-xl border border-canvas-border bg-white px-3.5 text-xs font-bold text-ink transition hover:border-pine hover:bg-surface-muted sm:w-auto"
              >
                Buka
              </Link>
            </div>
          </div>
        </section>

        {/* Bagian 3: Daftar Persiapan Awal (Hanya tampil jika toko baru belum siap penuh) */}
        {showSetupGuide && (
          <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-emerald-50/50 px-5 py-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Persiapan Awal Kasir ({completedSteps} dari {setupSteps.length}{" "}
                  selesai)
                </h2>
                <p className="text-xs text-slate-600">
                  Selesaikan prasyarat di bawah agar terminal siap melayani
                  transaksi harian.
                </p>
              </div>
              <div
                aria-label={`Progres persiapan ${completedSteps} dari ${setupSteps.length}`}
                className="h-2.5 w-36 overflow-hidden rounded-full bg-slate-200"
              >
                <div
                  className="h-full rounded-full bg-emerald-700 transition-all"
                  style={{
                    width: `${Math.round((completedSteps / setupSteps.length) * 100)}%`,
                  }}
                />
              </div>
            </div>

            <ol className="divide-y divide-slate-200">
              {setupSteps.map((step, index) => (
                <li
                  key={step.title}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex items-start gap-3">
                    {step.done ? (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="mt-0.5 h-5 w-5 shrink-0 text-slate-500"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {index + 1}. {step.title}
                      </div>
                      <p className="text-xs text-slate-600">{step.desc}</p>
                    </div>
                  </div>
                  <Link
                    href={step.href}
                    className={`inline-flex min-h-11 items-center rounded-xl px-4 text-xs font-bold transition ${
                      step.done
                        ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                        : "bg-slate-900 text-white hover:bg-slate-800"
                    }`}
                  >
                    {step.cta}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Bagian 4: Kontrol Manajemen (Khusus OWNER/ADMIN) atau Info Peran Staf */}
        {auth.canSwitchStore ? (
          <section className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Laporan Omzet, Laba &amp; Audit
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Pantau estimasi laba kotor, unduh laporan Excel (.xlsx), dan
                  tinjau aktivitas tim.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/reports"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white transition hover:bg-emerald-800"
                >
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                  Buka Laporan
                </Link>
                <Link
                  href="/audit-logs"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  Audit Log
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Cabang &amp; Akses Tim ({auth.role})
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Tambah outlet cabang baru, atur kebijakan stok, dan kelola
                  akun kasir atau gudang.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/settings?tab=stores"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                >
                  <Store className="h-4 w-4" aria-hidden="true" />
                  Cabang
                </Link>
                <Link
                  href="/settings?tab=staff"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Staf &amp; Peran
                </Link>
              </div>
            </div>
          </section>
        ) : (
          <section className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Hak Akses Akun ({auth.role})
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Akun Anda bertugas pada cabang [{auth.store.code}]{" "}
                {auth.store.name}. Hubungi OWNER atau ADMIN apabila memerlukan
                perubahan cabang atau pengaturan toko.
              </p>
            </div>
          </section>
        )}
      </main>
    </WorkspaceShell>
  );
}
