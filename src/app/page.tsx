import {
  ArrowRight,
  BarChart3,
  Check,
  Layers,
  Printer,
  ShieldCheck,
  ShoppingCart,
  Store,
  Wallet,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedAuthContext } from "@/server/auth/guard";

export default async function HomePage() {
  const auth = await getVerifiedAuthContext();
  if (auth) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-canvas text-slate-900">
      <a href="#main-content" className="skip-link">
        Lompat ke konten utama
      </a>

      {/* Header Navigasi Ringkas */}
      <header className="sticky top-0 z-30 border-b border-emerald-950/30 bg-emerald-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2.5 rounded-xl pr-1 focus-visible:outline-white"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white ring-1 ring-white/20">
              <Store className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-extrabold leading-tight tracking-tight text-white">
                Grosir<span className="text-emerald-200">POS</span>
              </div>
              <div className="hidden text-[11px] font-semibold text-emerald-100 sm:block">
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
              className="flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold text-emerald-50 transition hover:bg-emerald-800 hover:text-white focus-visible:outline-white"
            >
              Fitur Utama
            </a>
            <a
              href="#alur"
              className="flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold text-emerald-50 transition hover:bg-emerald-800 hover:text-white focus-visible:outline-white"
            >
              Alur Kerja
            </a>
            <a
              href="#keamanan"
              className="flex min-h-11 items-center rounded-xl px-3.5 text-xs font-bold text-emerald-50 transition hover:bg-emerald-800 hover:text-white focus-visible:outline-white"
            >
              Kontrol &amp; Keamanan
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-xl border border-emerald-700 bg-emerald-800 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-700 focus-visible:outline-white sm:px-4"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center rounded-xl bg-white px-3.5 text-xs font-extrabold text-emerald-950 transition hover:bg-emerald-50 focus-visible:outline-white sm:px-4"
            >
              Daftar Toko
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        {/* Hero Section Asimetris (7/5 Desktop, Rapi di Tablet & HP) */}
        <section className="mx-auto max-w-6xl px-4 pt-8 pb-10 sm:px-6 sm:pt-12 sm:pb-14">
          <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Kolom Kiri (7/12): Pesan Utama & CTA */}
            <div className="lg:col-span-7 lg:pt-2">
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-4xl lg:text-[2.6rem] lg:leading-[1.15]">
                Kasir dan stok untuk toko grosir, agen sembako, dan eceran.
              </h1>

              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-700 sm:text-base">
                Hitung harga bertingkat per Pcs, Renceng, Dus, atau Kilogram
                secara otomatis. Kasir tetap bisa mencetak struk saat internet
                putus, rekonsiliasi laci shift tercatat rapi, dan laporan laba
                kotor siap diekspor ke Excel.
              </p>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/register"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 text-sm font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
                >
                  <span>Daftarkan Toko Baru</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-bold text-slate-900 transition hover:bg-surface-muted"
                >
                  Masuk ke Akun Toko
                </Link>
              </div>

              {/* Fakta Ringkas Kemampuan Nyata */}
              <ul className="mt-7 grid gap-2.5 border-t border-canvas-border pt-6 text-xs font-semibold text-slate-700 sm:grid-cols-3">
                <li className="flex items-center gap-2">
                  <Check
                    className="h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>Multi-cabang &amp; 4 peran staf</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check
                    className="h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>Struk thermal 80mm &amp; barcode</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check
                    className="h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>Mode offline &amp; sinkron otomatis</span>
                </li>
              </ul>
            </div>

            {/* Kolom Kanan (5/12): Cuplikan Nyata Transaksi Kasir Grosir */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-canvas-border border-t-4 border-t-emerald-700 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold text-slate-900">
                        Contoh Keranjang Kasir (POS)
                      </div>
                      <div className="font-mono text-[11px] text-slate-600">
                        [PST] Gudang &amp; Toko Pusat
                      </div>
                    </div>
                  </div>
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-900">
                    Shift Aktif
                  </span>
                </div>

                {/* Baris Contoh Item Grosir + Timbangan */}
                <div className="divide-y divide-slate-100 py-2">
                  <div className="py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-extrabold text-slate-900">
                          Indomie Mi Goreng Spesial 85g
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-extrabold text-emerald-900">
                            Grosir 5+ Dus
                          </span>
                          <span className="text-slate-600 line-through">
                            Rp 118.000
                          </span>
                          <span className="font-bold text-emerald-800">
                            Rp 115.000 / Dus
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-xs font-extrabold tabular-nums text-slate-900">
                          Rp 575.000
                        </div>
                        <div className="text-[11px] text-slate-600">
                          5 Dus (200 PCS)
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-extrabold text-slate-900">
                          Beras Ramos Premium Curah
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600">
                          Barang timbangan • 2,5 KG × Rp 15.000
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-xs font-extrabold tabular-nums text-slate-900">
                          Rp 37.500
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Desimal akurat
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Ringkasan Total */}
                <div className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-surface-muted p-3.5 text-xs">
                  <div className="flex justify-between text-emerald-800">
                    <span className="font-semibold">Hemat Harga Grosir</span>
                    <strong className="tabular-nums">-Rp 15.000</strong>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                    <span className="font-extrabold text-slate-900">
                      TOTAL BAYAR
                    </span>
                    <span className="text-lg font-extrabold tabular-nums text-emerald-800">
                      Rp 612.500
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
                    <span>Split Payment: Tunai + QRIS</span>
                    <span className="font-mono font-bold text-slate-800">
                      Cetak 80mm siap
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bagian 2: Fitur Operasional Nyata (Tata Letak Berirama Asimetris) */}
        <section
          id="fitur"
          className="border-t border-canvas-border bg-surface-muted py-10 sm:py-14"
        >
          <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Dirancang untuk ritme kasir harian dan stok grosir.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                Setiap modul terhubung langsung antara layar kasir, laci uang
                tunai, mutasi gudang, dan laporan laba cabang.
              </p>
            </div>

            {/* Baris Atas Asimetris 7/5 */}
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="rounded-2xl bg-emerald-900 p-6 text-white lg:col-span-7">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-800 text-emerald-100">
                    <WifiOff className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-lg font-extrabold text-white">
                    Kasir Multi-Satuan yang Tetap Jalan Saat Offline
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-emerald-50">
                  Pindai barcode per Pcs, Renceng, atau Dus dengan konversi stok
                  otomatis ke satuan dasar. Saat koneksi internet terputus,
                  transaksi disimpan di antrean lokal browser dan tersinkron
                  otomatis saat online kembali, lengkap dengan deteksi selisih
                  harga (<em>price drift</em>).
                </p>
                <div className="mt-5 grid gap-2.5 text-xs font-semibold text-emerald-100 sm:grid-cols-2">
                  <div className="rounded-xl border border-emerald-800 bg-emerald-950/45 px-3.5 py-2.5">
                    Parkir keranjang (F8) &amp; bayar cepat (F9)
                  </div>
                  <div className="rounded-xl border border-emerald-800 bg-emerald-950/45 px-3.5 py-2.5">
                    Split payment Tunai, QRIS, dan Transfer Bank
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-canvas-border bg-white p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                      <Wallet className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-extrabold text-slate-900">
                      Shift Kasir, Laci Tunai &amp; Retur Sebagian
                    </h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-700">
                    Catat modal awal laci, kas keluar biaya operasional, dan
                    hitung uang fisik saat tutup shift untuk melihat selisih
                    kurang atau lebih secara otomatis. Retur barang sebagian
                    langsung mengembalikan stok dan memotong omzet bersih.
                  </p>
                </div>
                <div className="mt-5 flex items-center gap-2 rounded-xl border border-slate-200 bg-surface-muted px-3.5 py-2.5 text-xs font-bold text-slate-800">
                  <Printer
                    className="h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>
                    Ringkasan tutup shift &amp; kop struk 80mm dapat diatur per
                    cabang
                  </span>
                </div>
              </div>
            </div>

            {/* Baris Bawah 3-State Grid (1 col phone -> 2 col tablet -> 3 col desktop) */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-2xl border border-canvas-border bg-white p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Layers className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3.5 text-base font-extrabold text-slate-900">
                  HPP Rata-Rata &amp; Transfer Cabang
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Setiap restok pembelian menghitung ulang HPP rata-rata
                  bergerak (<em>moving average</em>). Pemindahan stok antar
                  cabang dicatat atomik keluar-masuk tanpa risiko selisih.
                </p>
              </div>

              <div className="rounded-2xl border border-canvas-border bg-white p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <BarChart3 className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3.5 text-base font-extrabold text-slate-900">
                  Laporan Laba &amp; Ekspor Excel (.xlsx)
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Pantau omzet bersih, estimasi HPP, laba kotor, dan margin per
                  cabang atau gabungan seluruh toko. Unduh buku kerja Excel asli
                  4 lembar untuk pembukuan.
                </p>
              </div>

              <div className="rounded-2xl border border-canvas-border bg-white p-5 sm:col-span-2 lg:col-span-1">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3.5 text-base font-extrabold text-slate-900">
                  Kontrol Peran RBAC &amp; Audit Log
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Pisahkan wewenang Owner, Admin, Kasir, dan Staf Gudang. Setiap
                  pembatalan struk, retur, koreksi stok, transfer, dan ganti
                  sandi tercatat lengkap dengan nama staf dan waktu WIB.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bagian 3: Alur Pemakaian Harian */}
        <section id="alur" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="rounded-2xl border border-canvas-border bg-white p-6 sm:p-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                Mulai operasional toko dalam 3 langkah.
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                Pendaftaran toko membuat akun Owner dan cabang utama secara
                mandiri tanpa instalasi rumit.
              </p>
            </div>

            <ol className="mt-6 grid gap-5 md:grid-cols-3">
              <li className="rounded-xl border border-slate-200 bg-surface-muted p-4">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-extrabold text-white">
                  1
                </span>
                <h3 className="mt-3 text-sm font-extrabold text-slate-900">
                  Buat profil toko &amp; daftar produk
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Isi nama toko, kop dan footer struk 80mm, kebijakan stok, lalu
                  masukkan barang beserta satuan grosir dan harga bertingkatnya.
                </p>
              </li>

              <li className="rounded-xl border border-slate-200 bg-surface-muted p-4">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-extrabold text-white">
                  2
                </span>
                <h3 className="mt-3 text-sm font-extrabold text-slate-900">
                  Ikat terminal kasir &amp; buka shift
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Hubungkan browser kasir ke kode terminal outlet, masukkan
                  modal awal laci tunai, lalu layani transaksi dengan barcode
                  scanner atau layar sentuh.
                </p>
              </li>

              <li className="rounded-xl border border-slate-200 bg-surface-muted p-4">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-extrabold text-white">
                  3
                </span>
                <h3 className="mt-3 text-sm font-extrabold text-slate-900">
                  Tutup shift &amp; pantau laporan laba
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Hitung uang fisik laci di akhir hari, cetak laporan tutup
                  shift 80mm, dan cek omzet bersih serta unduh laporan Excel
                  dari dasbor Owner.
                </p>
              </li>
            </ol>
          </div>
        </section>

        {/* Bagian 4: Penutup & Akses Masuk / Registrasi */}
        <section
          id="keamanan"
          className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16"
        >
          <div className="flex flex-col justify-between gap-6 rounded-2xl bg-emerald-900 p-6 text-white sm:p-8 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="text-2xl font-extrabold tracking-tight text-white">
                Siap dipakai di meja kasir hari ini.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-emerald-100">
                Daftarkan toko baru secara mandiri untuk mencoba langsung, atau
                masuk menggunakan akun staf dan cabang yang sudah dibuat.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/register"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-extrabold text-emerald-950 transition hover:bg-emerald-50 focus-visible:outline-white"
              >
                <span>Daftarkan Toko Baru</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-emerald-700 bg-emerald-800 px-6 text-sm font-bold text-white transition hover:bg-emerald-700 focus-visible:outline-white"
              >
                Masuk ke Akun Toko
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer Ringkas */}
      <footer className="border-t border-canvas-border bg-surface-muted">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 py-6 text-xs text-slate-600 sm:flex-row sm:items-center sm:px-6">
          <div className="font-bold text-slate-800">
            GrosirPOS · Sistem Kasir &amp; Persediaan Multi-Cabang
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center font-bold text-emerald-800 hover:underline"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center font-bold text-emerald-800 hover:underline"
            >
              Daftarkan Toko
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
