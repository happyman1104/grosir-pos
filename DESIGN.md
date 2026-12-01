# DESIGN.md: Nusantara Ledger (Sistem Desain GrosirPOS)

Dokumen ini menjadi sumber arah desain (identitas, palet warna terverifikasi WCAG AA, tipografi, dial ritme, motif identitas, dan keputusan komponen) untuk seluruh antarmuka **GrosirPOS**.

## Design Read & Identitas Produk
- **Design Read**: Aplikasi SaaS POS multi-cabang & halaman publik untuk pemilik toko grosir, agen sembako, dan kasir Indonesia, bergaya **Nusantara Ledger** (warm editorial commerce + terminal kasir taktil), `Dial: ENERGY 2 / RHYTHM 3 / MOTION 2`.
- **Pengguna Utama**: Kasir dan pemilik toko yang bekerja 8 hingga 12 jam di bawah lampu toko yang terang, berpindah cepat antara barcode scanner, HP/tablet sentuh, dan PC kasir.
- **Karakter Visual**: Hangat seperti kertas buku kas grosir, tegas pada angka rupiah, berwibawa pada panel fokus gelap, dan langsung dapat dikenali sebagai GrosirPOS meski logo disembunyikan.

## Dial Liveliness (Berlaku Konsisten)
- `Dial: ENERGY 2 / RHYTHM 3 / MOTION 2`
  - **ENERGY 2 (Balanced-Confident)**: Permukaan kertas hangat (*Warm Paper*) dipadukan satu panel fokus gelap (*Deep Pine*) per layar dan satu aksen tegas (*Terracotta Copper*) hanya pada momen keputusan utama.
  - **RHYTHM 3 (Varied & Hierarchical)**: Setiap halaman memiliki komposisi dan titik fokus sesuai tugas nyatanya (bukan pengulangan kotak header putih + 4 kartu identik + tabel).
  - **MOTION 2 (Purposeful Transitions)**: Transisi masuk halus (`220ms`) pada panel fokus, modal bottom-sheet, dan Command Palette (`Ctrl+K`), ditambah efek tekan taktil (`active:scale-[0.99]`) pada tombol kasir. Seluruh gerak non-esensial berhenti total pada `prefers-reduced-motion: reduce`. Tidak ada `animate-pulse` pada status diam.

## Palet Warna (2 Warna Inti + 1 Aksen Spesial, Seluruhnya Lolos WCAG AA >= 4.5:1)
- **Permukaan Netral Hangat (Anti Putih-Abu Dingin)**:
  - Kanvas halaman (`bg-canvas` / `--background`): **Warm Paper** `#f5f2eb` (kontras teks utama `#161b18` **15.60:1**; teks sekunder `#4b554f` **6.93:1**).
  - Permukaan inset & bar sekunder (`bg-surface-muted` / `--surface-muted`): **Linen Sand** `#ebe5d8` (kontras teks utama **13.90:1**; teks sekunder **6.17:1**).
  - Permukaan kartu/modal utama: **Pure Chalk** `#ffffff` dengan garis tepi hangat `#dcd4c3` (`border-canvas-border`).
  - Teks utama (`text-ink`): **Espresso Ink** `#161b18`.
  - Teks sekunder (`text-ink-muted`): **Warm Slate** `#4b554f`. Hindari `slate-400` untuk teks terbaca.
- **Warna Inti 1 (Brand Anchor)**: **Deep Pine** `#0b3b2e` (`bg-pine`, kontras teks putih **12.51:1**, teks `#d8ede4` **10.22:1**) dan `#07281f` (`bg-pine-deep`). Digunakan pada sidebar kiri, panel fokus utama (Omzet Hari Ini di Dashboard, Panel Bayar di POS, Kartu Fokus di halaman operasional), dan panel merek Auth.
- **Warna Inti 2 (Struktur Sekunder & Konfirmasi)**: **Forest Emerald** `#047857` (`emerald-700`, **5.48:1** dengan putih) untuk status sukses, stok aman, dan label positif.
- **1 Aksen Spesial (Hanya di Momen Kunci)**: **Terracotta Copper** `#b84a1c` (`bg-copper`, kontras putih **5.21:1**) dan `#9a3b14` (`hover:bg-copper-hover`, **6.98:1** dengan putih), plus tint `#fdf0e9` (`bg-copper-tint`) dengan teks `#8c330f` (`text-copper-ink`, **7.25:1**). Dipakai hemat khusus pada CTA primer transaksi (*Bayar & Selesaikan*, *Buka Kasir*, *Tambah Produk*, *Daftarkan*), penanda navigasi aktif, dan indikator `:focus-visible`.
- **Aksen Status Semantik**:
  - Peringatan / Parkir / Retur / Offline: **Amber** `#b45309` (`amber-700`) atau teks `#78350f` di atas `#fffbeb`.
  - Bahaya / Void / Stok Minus: **Red** `#dc2626` (`red-600`).

## Tipografi (3 Peran Jelas)
- **Font Display (`font-display` / `--font-bricolage`)**: **Bricolage Grotesque**
  - *Alasan*: Memberi karakter tegas dan modern pada judul halaman (`h1`), headline Landing Page, dan angka finansial besar (omzet, total bayar) sehingga langsung membedakan GrosirPOS dari template SaaS generik.
- **Font Antarmuka (`font-sans` / `--font-jakarta-sans`)**: **Plus Jakarta Sans**
  - *Alasan*: Keterbacaan optimal untuk antarmuka bahasa Indonesia ukuran 12px hingga 15px, dengan dukungan `tabular-nums` agar nominal rupiah sejajar rapi.
- **Font Kode & Struk (`font-mono` / `--font-ibm-plex-mono`)**: **IBM Plex Mono**
  - *Alasan*: Khusus nomor struk (`INV-...`), kode cabang (`[PST]`), SKU/barcode, nomor shift (`SHF-...`), dan pratinjau struk thermal 80mm.
- **Label & Heading**: Gunakan sentence/title case yang bersih (`font-semibold`/`font-bold`). Hindari label `uppercase tracking-wider` yang berlebihan.

## Motif Identitas (*Identity Motif*) & Latar Visual Tematik (R-07, R-19, R-22)
1. **Ilustrasi Editorial Toko Grosir (`public/images/grosir-ledger-bg.jpg`)**: Ilustrasi khusus rak sembako, karung beras, dus karton, meja kasir, printer thermal 80mm, dan barcode scanner dalam palet Deep Pine + Warm Paper + Copper. Dipakai sebagai latar atmosferik dengan *scrim* Deep Pine gelap (`>= 80%`) pada Hero Landing Page, Panel Merek Login/Register, dan Panel Fokus Dashboard agar teks putih tetap lolos kontras `> 10:1` (R-25).
2. **Motif Kanvas Grosir Seamless (`public/images/grosir-motif-bg.svg`)**: Pola garis tipis (`~6.5%` opasitas) berbentuk dus grosir, strip barcode, struk 80mm, dan timbangan di atas kanvas *Warm Paper* (`#f5f2eb`) dengan gerak *drift* sangat pelan (`55s`), menjaga kontras teks `> 14:1` di seluruh halaman kerja.
3. **Kontrol Jeda Animasi (`AmbientMotionToggle`, R-39)**: Seluruh animasi latar berdurasi `> 5s` (`bg-grosir-canvas`, `hero-art-drift`, `barcode-scan-beam`) memiliki tombol **Jeda / Putar Animasi** nyata di header serta otomatis berhenti saat `prefers-reduced-motion: reduce`.
4. **Garis Potong Nota (`.ledger-divider`)**: Garis putus-putus hangat (`border-dashed border-[#cfc5b0]`) yang memisahkan ringkasan angka dan detail, merujuk langsung pada nota grosir dan struk kasir fisik.
5. **Satu Panel Fokus Gelap (*Deep Pine Focal Panel*)**: Setiap layar utama menonjolkan 1 panel gelap `#0b3b2e` berisi keputusan atau angka terpenting (Omzet & Shift di Dashboard, Ringkasan Bayar di POS, Status Kasir Aktif di Shift, Omzet & Margin di Laporan), sehingga ritme halaman tidak pernah datar.
6. **Tag Seri Monospace**: Kode cabang `[PST]`, kode terminal `KASIR-01`, dan nomor seri struk selalu tampil sebagai penanda indeks monospace yang konsisten.

## Keputusan Komponen & Alasan Satu Baris (R-31)
- **Navigasi & Command Palette (`Ctrl+K`)**: Sidebar *Deep Pine* lipat otomatis di `/pos`, bottom nav 5 tab di HP, plus palet lompat cepat `Ctrl+K` di top bar agar Owner/Admin bisa berpindah modul atau cabang dalam satu ketukan.
- **Skeleton Loading States (R-27)**: Setiap halaman memuat dengan rangka *skeleton* bernuansa *Warm Paper* berlabel `aria-busy="true"` agar tidak ada kedipan layar teks kosong.
- **Ikon (`lucide-react`)**: Hanya ikon operasional konkret (keranjang, struk, barcode, laci kas, kode hash); dilarang memakai ikon AI generik (`Sparkles`, `Wand`, `Orb`).
- **Border Radius & Shadow**: `rounded-2xl` untuk panel utama, `rounded-xl` untuk tombol/input, `rounded-lg` untuk badge status. Bayangan besar (`shadow-xl`/`shadow-2xl`) dibatasi hanya untuk modal, Command Palette, dan floating checkout bar. Tanpa `backdrop-blur` bertumpuk.
- **Aksesibilitas**: Target sentuh minimum `44px` (`min-h-11`), `cursor: pointer` satu pintu di CSS base, cincin `:focus-visible` `#b84a1c` (`2px solid`), dan dukungan tombol `Escape` pada seluruh modal/sheet.
