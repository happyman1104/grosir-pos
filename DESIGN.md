# DESIGN.md: Arah Visual & Sistem Desain GrosirPOS

Dokumen ini menjadi sumber arah desain (identity, palet, tipografi, dial ritme, dan keputusan visual) untuk seluruh antarmuka **GrosirPOS**.

## Identitas & Karakter Produk
- **Produk**: GrosirPOS, aplikasi kasir dan persediaan multi-cabang untuk agen sembako, toko kelontong, dan grosir di Indonesia.
- **Pengguna Utama**: Kasir dan pemilik toko yang bekerja 8 hingga 12 jam di bawah lampu toko yang terang, sering berpindah antara barcode scanner, layar sentuh tablet, dan keyboard PC.
- **Karakter Visual**: Lugas, kontras tinggi, tenang untuk kerja harian, dan cepat dipindai angka rupiahnya.

## Dial Liveliness (Berlaku Konsisten)
- `Dial: ENERGY 1 / RHYTHM 2 / MOTION 1`
  - **ENERGY 1 (Calm)**: Permukaan terang bersih tanpa gradasi dekoratif atau kilau agar mata kasir tidak cepat lelah saat melayani antrean panjang.
  - **RHYTHM 2 (Balanced)**: Komposisi antar bagian bervariasi berdasarkan bobot keputusan (misalnya omzet harian & status shift menonjol dibanding informasi terminal/kebijakan), bukan deretan kartu identik.
  - **MOTION 1 (Hover & Feedback Only)**: Transisi hanya untuk umpan balik interaksi (hover, focus, klik). Tidak ada animasi loop tanpa henti (`animate-pulse` dilarang pada status diam) dan seluruh transisi non-esensial berhenti pada `prefers-reduced-motion: reduce`.

## Palet Warna (Maks. 2 Warna Inti + 1 Aksen Status, Lolos WCAG AA 4.5:1)
- **Netral & Permukaan Berwarna Halus (Anti Monoton Putih)**:
  - Latar halaman (`--background` / `bg-canvas`): **Sage Mist** `#e7efeb` (kontras `slate-900` 15.25:1, `slate-600` 6.47:1; cukup bertinta hijau-abu agar kartu putih terpisah tegas tanpa terasa silau atau monoton).
  - Bar navigasi sekunder & panel inset (`--surface-muted` / `bg-surface-muted`): **Mint Mist** `#f2f7f4` (kontras `slate-900` 16.48:1, `slate-700` 9.56:1).
  - Permukaan kartu/modal: `#ffffff` (`white`) dengan garis batas harmonis `#cfe0d8` / `slate-200`.
  - Teks utama: `#0f172a` (`slate-900`).
  - Teks sekunder: `#475569` (`slate-600`, 7.58:1 di atas putih, 6.47:1 di atas `#e7efeb`) dan `#64748b` (`slate-500`, 4.76:1 di atas putih). Hindari `slate-400` untuk teks terbaca (2.56:1 gagal AA).
  - Garis batas: `#cbd5e1` (`slate-300`) untuk kontrol interaktif dan `#cfe0d8` (`border-canvas-border`) / `#e2e8f0` (`slate-200`) untuk pembatas permukaan.
- **Warna Inti 1 (Merek Utama)**: **Deep Forest & Emerald**
  - Sidebar kiri workspace (`WorkspaceShell`): `#064e3b` (`emerald-900`, 9.72:1 dengan teks putih; 9.23:1 dengan `emerald-50`; 7.58:1 dengan `emerald-200`), dapat dilipat (*collapsible*) dari `240px` menjadi bilah ikon `72px` dan otomatis ringkas saat membuka `/pos` agar ruang katalog serta keranjang maksimal.
  - Aksi utama (*Bayar & Selesaikan*, *Buka Kasir*, tombol sorot POS): `#047857` (`emerald-700`, 5.48:1 dengan putih) dan `#065f46` (`emerald-800`, 7.68:1 dengan putih).
  - Top bar atas: 1 baris ramping (`~60px`) berlatar *Mint Mist* (`#f2f7f4`) khusus kontrol konteks (toggle sidebar, judul halaman aktif, pemilih cabang, status terminal, ubah sandi, dan keluar).
- **Warna Inti 2 (Kontras Aksi Sekunder)**: **Slate Ink** `#0f172a` (`slate-900`, 17.85:1 dengan teks putih). Digunakan untuk aksi struktural non-finansial (pencarian, uang pas, tombol sekunder solid).
- **Aksen Status Semantik (Hanya untuk Kondisi Nyata)**:
  - Peringatan / Parkir / Retur / Offline: **Amber** `#b45309` (`amber-700`, 5.02:1 dengan putih) atau teks `#78350f` (`amber-900`) di atas `#fffbeb` (`amber-50`).
  - Bahaya / Void / Stok Minus: **Red** `#dc2626` (`red-600`, 4.83:1 dengan putih).

## Tipografi
- **Font Antarmuka (`--font-sans`)**: **Plus Jakarta Sans**
  - *Alasan*: Dirancang dengan keterbacaan tinggi untuk bahasa Indonesia, bentuk huruf terbuka pada ukuran kecil (12px hingga 14px), dan mendukung angka tabular (`tabular-nums`) yang rapi saat menampilkan nominal rupiah dan kuantitas stok.
- **Font Kode & Struk (`--font-mono`)**: **IBM Plex Mono**
  - *Alasan*: Khusus nomor struk (`INV-...`), kode SKU/barcode, dan simulasi cetak struk thermal 80mm agar penyelarasan karakter sejajar dengan kertas kasir fisik.
- **Label & Heading**: Gunakan sentence/title case yang tegas (`font-semibold`/`font-bold`). Hindari label `uppercase` dengan `tracking-wider` berlebihan sebagai gaya default.

## Keputusan Komponen & Alasan Satu Baris (R-31)
- **Layout**: Setiap halaman menonjolkan 1 titik fokus utama (di `/dashboard`: ringkasan omzet & shift aktif hari ini; di `/pos`: alur scan/katalog kiri ke keranjang & bayar kanan).
- **Ikon (`lucide-react`)**: Dipilih karena ketebalan garis konsisten untuk simbol operasional kasir (keranjang, struk, barcode, laci kas); ikon dekoratif selalu diberi `aria-hidden="true"`, dan tombol panah (`ArrowRight`) hanya dipakai bila memberi arah alur eksplisit, bukan di setiap tombol.
- **Border Radius**: `rounded-2xl` untuk wadah panel utama, `rounded-xl` untuk tombol dan input, `rounded-lg` untuk badge status fungsional (tidak semua elemen berbentuk pil).
- **Shadow & Blur**: Kartu datar dengan border tipis sebagai default; bayangan (`shadow-lg`/`shadow-2xl`) hanya untuk modal dan toast mengambang agar hierarki tumpukan jelas. Tidak memakai `backdrop-blur` bertumpuk di header dan modal.
- **Target Sentuh & Fokus Keyboard**: Seluruh kontrol interaktif minimum `44px` (`min-h-11`), `cursor: pointer` diatur sekali di base CSS, cincin `:focus-visible` kontras tinggi `2px solid #047857`, dan seluruh modal serta drawer mobile dapat ditutup dengan tombol `Escape`.
