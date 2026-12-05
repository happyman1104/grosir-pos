import {
  ArrowRight,
  BarChart3,
  Check,
  Layers,
  Printer,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Wallet,
  WifiOff,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AmbientMotionToggle } from "@/components/layout/AmbientMotionToggle";
import { getVerifiedAuthContext } from "@/server/auth/guard";

const DEMO_BARCODE_BARS = [
  2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 2, 1, 3, 1, 1, 2, 1, 3, 2,
  1, 2, 1, 1, 3, 1, 2,
];

export default async function HomePage() {
  const auth = await getVerifiedAuthContext();
  if (auth) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-grosir-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Lompat ke konten utama
      </a>

      {/* Header Navigasi Nusantara Ledger */}
      <header className="sticky top-0 z-30 border-b border-pine-deep bg-pine text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2.5 rounded-xl pr-1 focus-visible:outline-white"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-copper text-white shadow-xs">
              <Store className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="font-display text-base font-extrabold leading-tight tracking-tight text-white">
                Grosir<span className="text-[#f3b699]">POS</span>
              </div>
              <div className="hidden text-[11px] font-semibold text-[#d8ede4] sm:block">
                Kasir &amp; Persediaan Grosir
              </div>
            </div>
          </Link>

          <nav
            aria-label="Navigasi beranda"
            className="hidden items-center gap-1 md:flex"
          >
            <a
              href="#fitur"
              className="flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold text-[#d8ede4] transition hover:bg-white/10 hover:text-white focus-visible:outline-white"
            >
              Kemampuan Inti
            </a>
            <a
              href="#operasional"
              className="flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold text-[#d8ede4] transition hover:bg-white/10 hover:text-white focus-visible:outline-white"
            >
              Kasir &amp; Pemilik
            </a>
            <a
              href="#mulai"
              className="flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold text-[#d8ede4] transition hover:bg-white/10 hover:text-white focus-visible:outline-white"
            >
              Akses Sistem
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <AmbientMotionToggle variant="dark" compact />
            <Link
              href="/shop"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#f3b699]/40 bg-white/10 px-2.5 text-xs font-bold text-[#f3b699] transition hover:bg-white/20 hover:text-white focus-visible:outline-white sm:px-3.5"
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sm:hidden">Belanja</span>
              <span className="hidden sm:inline">Belanja Online</span>
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/20 focus-visible:outline-white sm:px-4"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center rounded-xl bg-copper px-3 text-xs font-extrabold text-white transition hover:bg-copper-hover focus-visible:outline-white sm:px-4"
            >
              Daftar Toko
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        {/* Hero Asimetris 7/5: Panggung Ilustrasi Toko Grosir Deep Pine + Kartu Nota Kasir */}
        <section className="relative overflow-hidden border-b border-pine-deep bg-pine text-white">
          <Image
            src="/images/grosir-ledger-bg.jpg"
            alt=""
            width={1408}
            height={768}
            priority
            sizes="100vw"
            className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0b3b2e]/96 via-[#0b3b2e]/88 to-[#0b3b2e]/62"
          />

          <div className="relative z-10 mx-auto max-w-6xl px-4 pt-9 pb-12 sm:px-6 sm:pt-14 sm:pb-16">
            <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
              {/* Kolom Kiri (7/12) */}
              <div className="ledger-enter lg:col-span-7 lg:pt-2">
                <div className="font-mono text-xs font-bold text-[#f3b699]">
                  BUKU KAS &amp; KASIR MULTI-CABANG INDONESIA
                </div>
                <h1 className="font-display mt-2.5 text-3xl font-extrabold leading-[1.12] tracking-tight text-white sm:text-4xl lg:text-[2.85rem]">
                  Kasir cepat dan kendali stok untuk toko grosir, agen sembako,
                  dan eceran.
                </h1>

                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#d8ede4] sm:text-base">
                  Hitung harga bertingkat per Pcs, Renceng, Dus, atau Kilogram
                  secara otomatis. Banyak meja kasir tetap bisa melayani antrean
                  bersamaan walau internet putus, laci uang tiap shift terpisah
                  rapi, dan laporan laba siap diekspor ke Excel.
                </p>

                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  <Link
                    href="/register"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-copper px-6 text-sm font-extrabold text-white shadow-xs transition hover:bg-copper-hover focus-visible:outline-white active:scale-[0.99]"
                  >
                    <span>Daftarkan Toko Baru</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/shop"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-extrabold text-pine transition hover:bg-canvas focus-visible:outline-white"
                  >
                    <ShoppingBag className="h-4 w-4 text-copper" aria-hidden="true" />
                    <span>Belanja Online (Pembeli)</span>
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/25 bg-white/10 px-5 text-sm font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                  >
                    Masuk Akun Toko
                  </Link>
                </div>

                {/* Fakta Ringkas Kemampuan Nyata */}
                <ul className="mt-8 grid gap-2.5 border-t border-dashed border-white/20 pt-6 text-xs font-semibold text-[#d8ede4] sm:grid-cols-3">
                  <li className="flex items-center gap-2">
                    <Check
                      className="h-4 w-4 shrink-0 text-[#f3b699]"
                      aria-hidden="true"
                    />
                    <span>Multi-cabang &amp; multi-kasir paralel</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check
                      className="h-4 w-4 shrink-0 text-[#f3b699]"
                      aria-hidden="true"
                    />
                    <span>Struk thermal 80mm &amp; barcode</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check
                      className="h-4 w-4 shrink-0 text-[#f3b699]"
                      aria-hidden="true"
                    />
                    <span>Mode offline &amp; sinkron otomatis</span>
                  </li>
                </ul>
              </div>

              {/* Kolom Kanan (5/12): Cuplikan Nota Kasir Grosir + Animasi Scan Barcode */}
              <div className="ledger-enter lg:col-span-5">
                <div className="overflow-hidden rounded-2xl border border-white/15 bg-white text-ink shadow-xl">
                  {/* Header Nota */}
                  <div className="ledger-divider flex items-center justify-between gap-2 bg-[#faf7f2] px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine text-white">
                        <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <div className="text-xs font-extrabold text-ink">
                          Simulasi Nota Kasir (POS)
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-ink-muted">
                          [PST] KASIR-01 · Shift Aktif
                        </div>
                      </div>
                    </div>
                    <span className="rounded-lg bg-copper-tint px-2.5 py-1 font-mono text-[10px] font-extrabold text-copper-ink">
                      80mm
                    </span>
                  </div>

                  {/* Daftar Baris Belanja dengan Animasi Cetak Nota */}
                  <div className="divide-y divide-dashed divide-[#dcd4c3] px-5 py-1">
                    <div
                      className="receipt-print-row py-3"
                      style={{ animationDelay: "120ms" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold text-ink">
                            Indomie Mi Goreng Spesial 85g
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="rounded bg-copper-tint px-1.5 py-0.5 font-extrabold text-copper-ink">
                              Grosir 5+ Dus
                            </span>
                            <span className="text-ink-muted line-through">
                              Rp 118.000
                            </span>
                            <span className="font-bold text-pine">
                              Rp 115.000 / Dus
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-xs font-extrabold tabular-nums text-ink">
                            Rp 575.000
                          </div>
                          <div className="font-mono text-[10px] text-ink-muted">
                            5 Dus (200 PCS)
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      className="receipt-print-row py-3"
                      style={{ animationDelay: "260ms" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold text-ink">
                            Beras Ramos Premium Curah
                          </div>
                          <div className="mt-0.5 text-[11px] text-ink-muted">
                            Timbangan · 2,5 KG × Rp 15.000
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-xs font-extrabold tabular-nums text-ink">
                            Rp 37.500
                          </div>
                          <div className="font-mono text-[10px] text-ink-muted">
                            Desimal presisi
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Strip Pindai Barcode Tematik POS */}
                  <div className="border-t border-dashed border-[#dcd4c3] bg-[#faf7f2] px-5 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] font-bold text-ink-muted">
                          SCANNER 1D/2D SIAP
                        </div>
                        <div className="font-mono text-[11px] font-extrabold text-pine">
                          8990800123456
                        </div>
                      </div>
                      <div
                        aria-hidden="true"
                        className="relative flex h-8 items-stretch gap-0.5 overflow-hidden rounded-lg border border-canvas-border bg-white px-2.5 py-1.5"
                      >
                        {DEMO_BARCODE_BARS.map((width, index) => (
                          <span
                            key={index}
                            style={{ width: `${width}px` }}
                            className="h-full bg-ink/85"
                          />
                        ))}
                        <span className="barcode-scan-beam pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-copper shadow-[0_0_6px_rgba(184,74,28,0.8)]" />
                      </div>
                    </div>
                  </div>

                  {/* Panel Total Gelap Deep Pine */}
                  <div className="bg-pine-deep px-5 py-4 text-white">
                    <div className="ledger-divider-dark flex justify-between pb-2 text-xs text-[#d8ede4]">
                      <span className="font-semibold">Hemat Harga Grosir</span>
                      <strong className="tabular-nums text-[#f3b699]">
                        -Rp 15.000
                      </strong>
                    </div>
                    <div className="mt-2.5 flex items-baseline justify-between">
                      <span className="text-xs font-bold text-[#d8ede4]">
                        Total Bayar
                      </span>
                      <span className="font-display text-2xl font-extrabold tabular-nums text-white">
                        Rp 612.500
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#a9d5c4]">
                      <span>Split: Tunai + QRIS</span>
                      <span>INV-PST-20261201-KASIR-01-0042</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bagian 2: Kemampuan Inti dengan Ritme Asimetris (RHYTHM 3) */}
        <section
          id="fitur"
          className="border-y border-canvas-border bg-surface-muted py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="font-mono text-xs font-bold text-copper-ink">
                  01 / MESIN OPERASIONAL TOKO
                </div>
                <h2 className="font-display mt-1.5 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                  Dibangun untuk antrean ramai dan stok multi-satuan.
                </h2>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-ink-muted sm:text-sm">
                Setiap transaksi di meja kasir langsung menyambung ke saldo
                gudang, laci uang shift, dan hitungan laba kotor cabang.
              </p>
            </div>

            {/* Baris Utama Asimetris 7/5 */}
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="rounded-2xl bg-pine p-6 text-white lg:col-span-7">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-copper text-white">
                    <WifiOff className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-white">
                    Kasir Multi-Satuan yang Tetap Jalan Saat Offline
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#d8ede4]">
                  Pindai barcode per Pcs, Renceng, atau Dus dengan konversi stok
                  otomatis ke satuan dasar. Saat internet putus, transaksi
                  disimpan di antrean lokal browser dan tersinkron otomatis
                  ketika jaringan pulih, lengkap dengan deteksi selisih harga (
                  <em>price drift</em>).
                </p>
                <div className="mt-5 grid gap-2.5 text-xs font-semibold text-[#d8ede4] sm:grid-cols-2">
                  <div className="rounded-xl border border-white/15 bg-pine-deep/75 px-3.5 py-2.5">
                    Parkir keranjang (F8) &amp; bayar cepat (F9)
                  </div>
                  <div className="rounded-xl border border-white/15 bg-pine-deep/75 px-3.5 py-2.5">
                    3+ kasir paralel per cabang dengan stok anti-bentrok
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-canvas-border bg-white p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-copper-tint text-copper-ink">
                      <Wallet className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-display text-lg font-extrabold text-ink">
                      Shift per Terminal &amp; Retur Sebagian
                    </h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                    Setiap meja kasir membuka laci uang sendiri agar rekonsiliasi
                    tidak pernah tercampur. Catat kas keluar operasional, cek
                    selisih fisik laci saat tutup shift, dan proses retur
                    sebagian langsung ke stok.
                  </p>
                </div>
                <div className="mt-5 flex items-center gap-2 rounded-xl border border-canvas-border bg-[#faf7f2] px-3.5 py-2.5 text-xs font-bold text-ink">
                  <Printer
                    className="h-4 w-4 shrink-0 text-copper"
                    aria-hidden="true"
                  />
                  <span>
                    Kop, slogan, alamat cabang &amp; footer struk 80mm dapat
                    diatur mandiri
                  </span>
                </div>
              </div>
            </div>

            {/* Baris Bawah: Daftar Spesifikasi Editorial (Bukan 3 Kartu Seragam) */}
            <div className="divide-y divide-dashed divide-[#cfc5b0] rounded-2xl border border-canvas-border bg-white md:grid md:grid-cols-3 md:divide-x md:divide-y-0">
              <div className="p-5">
                <div className="flex items-center gap-2 text-xs font-bold text-pine">
                  <Layers className="h-4 w-4 text-copper" aria-hidden="true" />
                  <span>HPP &amp; Transfer Cabang</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                  Restok pembelian otomatis menghitung HPP rata-rata bergerak (
                  <em>moving average</em>). Transfer stok antar cabang tercatat
                  atomik keluar-masuk tanpa risiko selisih.
                </p>
              </div>

              <div className="p-5">
                <div className="flex items-center gap-2 text-xs font-bold text-pine">
                  <BarChart3
                    className="h-4 w-4 text-copper"
                    aria-hidden="true"
                  />
                  <span>Laporan Laba &amp; Excel (.xlsx)</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                  Pantau omzet bersih, estimasi HPP, laba kotor, dan margin per
                  cabang atau gabungan seluruh outlet. Unduh file Excel murni 4
                  worksheet siap pembukuan.
                </p>
              </div>

              <div className="p-5">
                <div className="flex items-center gap-2 text-xs font-bold text-pine">
                  <ShieldCheck
                    className="h-4 w-4 text-copper"
                    aria-hidden="true"
                  />
                  <span>RBAC 4 Peran &amp; Audit Log</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                  Pisahkan wewenang Owner, Admin, Kasir, dan Staf Gudang. Void
                  struk, retur, koreksi stok, transfer, hingga perubahan sandi
                  tercatat lengkap beserta waktu WIB.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bagian 3: Pemisahan Alur Meja Kasir vs Pemilik & Gudang (RHYTHM 3) */}
        <section
          id="operasional"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="font-mono text-xs font-bold text-copper-ink">
                02 / RITME KERJA HARIAN
              </div>
              <h2 className="font-display mt-1.5 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                Ringan di HP Owner, cepat di layar kasir.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                Pemilik bisa memantau omzet, stok kritis, dan laporan langsung
                dari HP tanpa geser layar samping, sementara kasir fokus pindai
                barang di PC atau tablet.
              </p>
            </div>

            <div className="divide-y divide-dashed divide-[#cfc5b0] rounded-2xl border border-canvas-border bg-white px-5 py-2 sm:px-6 lg:col-span-7">
              {[
                {
                  code: "01",
                  title: "Siapkan katalog multi-satuan & profil struk",
                  desc: "Atur kop struk 80mm, kebijakan stok ketat atau fleksibel, serta harga eceran hingga grosir bertingkat.",
                },
                {
                  code: "02",
                  title: "Ikat terminal per cabang & buka shift laci",
                  desc: "Setiap cabang bebas memakai kode KASIR-01, KASIR-02, dst. dengan laci kas terpisah agar uang tidak tercampur.",
                },
                {
                  code: "03",
                  title: "Layani antrean cepat & pantau dari mana saja",
                  desc: "Split payment Tunai/QRIS/Transfer, cetak struk 80mm, tutup shift di akhir hari, dan ekspor laporan laba Excel.",
                },
              ].map((step) => (
                <div
                  key={step.code}
                  className="flex items-start gap-4 py-4"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-pine font-mono text-xs font-extrabold text-white">
                    {step.code}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-ink">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bagian 4: Penutup & Akses Masuk / Registrasi */}
        <section
          id="mulai"
          className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16"
        >
          <div className="relative overflow-hidden rounded-2xl bg-pine p-6 text-white sm:p-8">
            <Image
              src="/images/grosir-ledger-bg.jpg"
              alt=""
              width={1408}
              height={768}
              sizes="100vw"
              className="hero-art-drift pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0b3b2e]/95 via-[#0b3b2e]/88 to-[#0b3b2e]/78"
            />

            <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-xl">
                <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
                  Siap dipakai di meja kasir hari ini.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#d8ede4]">
                  Daftarkan toko baru secara mandiri untuk langsung mengelola
                  cabang pertama Anda, atau masuk menggunakan akun staf yang
                  sudah terdaftar.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/register"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-copper px-6 text-sm font-extrabold text-white transition hover:bg-copper-hover focus-visible:outline-white"
                >
                  <span>Daftarkan Toko Baru</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/25 bg-white/10 px-6 text-sm font-bold text-white transition hover:bg-white/20 focus-visible:outline-white"
                >
                  Masuk ke Akun Toko
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer Ringkas */}
      <footer className="border-t border-canvas-border bg-surface-muted">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 py-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-6">
          <div className="font-bold text-ink">
            GrosirPOS · Sistem Kasir &amp; Persediaan Multi-Cabang
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/shop"
              className="inline-flex min-h-11 items-center font-bold text-pine hover:underline"
            >
              Belanja Online
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center font-bold text-pine hover:underline"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center font-bold text-copper-ink hover:underline"
            >
              Daftarkan Toko
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
