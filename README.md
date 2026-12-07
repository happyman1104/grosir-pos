# GrosirPOS: Platform SaaS Point of Sale Retail, Grosir Multi-Outlet & Ekosistem Belanja O2O Hyperlocal

**GrosirPOS** adalah platform **SaaS Point of Sale (POS) multi-tenant** dan **ekosistem belanja O2O (Online-to-Offline) hyperlocal** berbasis web & PWA yang dirancang khusus untuk toko kelontong modern, agen sembako, dan distributor grosir multi-cabang di Indonesia.

Dokumen `README.md` ini berfungsi sebagai **dokumen acuan utama (*single source of truth*)** baik untuk penyusunan dokumen bisnis (**Business Case** dan **Project Charter**) maupun panduan teknis pengembangan dan *deployment* produksi.

---

## Ringkasan Eksekutif (Executive Summary)

Banyak toko kelontong dan agen grosir di Indonesia masih mengelola kasir, multi-satuan (*Pcs / Renceng / Dus / Kg*), harga bertingkat grosir, stok antar cabang, dan pesanan online secara terpisah atau manual. Hal ini menyebabkan kebocoran stok, kesalahan hitung harga grosir/HPP, antrean lambat, dan ketertinggalan dari jaringan ritel modern seperti KlikIndomaret dan Alfagift.

**GrosirPOS** menyatukan operasional kasir fisik (offline-first), manajemen rantai pasok multi-cabang, dan etalase belanja online konsumen dalam **satu sumber kebenaran (*single source of truth*)** untuk stok, harga, loyalitas poin, dan laporan keuangan.

### Snapshot Kematangan Sistem Saat Ini

| Indikator | Capaian Terverifikasi |
| :--- | :--- |
| **Status Pengembangan** | **Tahap 1 (1A-1D) & Tahap 2 (2A-2D) Selesai 100%** (Siap Uji Bisnis & Persiapan Go-Live Produksi) |
| **Jumlah Model Database** | **43 model Prisma** terkelola melalui **20 file migrasi** terstruktur |
| **Jumlah Endpoint REST API** | **99 endpoint API** terisolasi multi-tenant & tervalidasi Zod |
| **Jumlah Halaman Aplikasi** | **26 halaman** (16 modul operasional toko, 2 auth toko, 7 aplikasi pembeli O2O, 1 beranda) |
| **Pengujian Otomatis** | **29 file test / 181 skenario Vitest** (100% lulus, 0 error TypeScript, 0 warning ESLint) |
| **Kesiapan Trafik** | Dioptimalkan untuk **100+ pengguna aktif bersamaan** (connection pool, optimistic locking, lightweight auth) |

---

## 1. Acuan Business Case (Masalah, Solusi & Nilai Bisnis)

### 1.1 Pernyataan Masalah (Problem Statement)
1. **Kompleksitas Grosir & Multi-Satuan**: Penjualan barang yang sama dalam berbagai satuan (misal 1 Dus = 40 Bungkus) dengan harga grosir bertingkat rentan salah hitung jika dicatat manual atau memakai kasir ritel biasa.
2. **Kebocoran Stok & Selisih Kas Laci**: Tidak adanya sinkronisasi antara penerimaan barang dari supplier, transfer antar cabang, retur barang, dan tutup shift kasir menyebabkan selisih kas dan selisih stok sulit diaudit.
3. **Terpisahnya Penjualan Offline & Online**: Agen sembako yang menerima pesanan lewat WhatsApp manual kerap mengalami *overselling* (barang terjual di kasir saat sudah dipesan online) serta kesulitan menghitung ongkos kirim berdasarkan jarak.
4. **Ketergantungan Internet di Toko Fisik**: Gangguan koneksi internet di toko/gudang dapat melumpuhkan transaksi kasir apabila aplikasi POS tidak mendukung mode *offline-first*.
5. **Keterbatasan Retensi Pelanggan**: Toko grosir lokal belum memiliki sistem voucher promo, poin loyalitas omnichannel, buku alamat pelanggan, dan pembayaran digital otomatis (QRIS/VA) seperti aplikasi ritel nasional.

### 1.2 Solusi & Proposisi Nilai (Value Proposition)
* **Satu Sistem Terpadu (POS + Rantai Pasok + O2O)**: Stok fisik kasir dan stok etalase online terhubung secara atomik melalui mekanisme `qtyOnHand - reservedQty`.
* **Otomatisasi Harga Grosir & HPP Akurat**: Server menghitung otomatis *price tier* grosir, konversi satuan dasar, dan pembaruan HPP metode *Moving Average* saat menerima barang dari Purchase Order.
* **Setara Pengalaman Ritel Modern (KlikIndomaret / Alfagift)**: Etalase PWA mobile-first per toko, deteksi cabang terdekat otomatis via GPS (Haversine), ongkir dinamis per km + batas radius antar, slot pengiriman, foto bukti kirim, ulasan bintang, voucher promo, poin loyalitas omnichannel, chat toko-pelanggan, serta pembayaran QRIS Dinamis & Virtual Account (BCA/BRI/BNI/Mandiri) dengan *auto-expire*.
* **Tetap Berjalan Saat Offline**: Kasir dapat tetap bertransaksi menggunakan penyimpanan lokal IndexedDB dengan sinkronisasi otomatis dan deteksi *price drift* saat koneksi pulih.
* **Siap Monetisasi SaaS Multi-Tenant**: Satu instalasi aplikasi melayani banyak pemilik toko (*tenant*) dengan isolasi data ketat dan fondasi kredit `TenantWallet` untuk add-on berbayar (seperti notifikasi WA otomatis).

### 1.3 Manfaat Bisnis Terukur (Expected Business Benefits)
* **Efisiensi Operasional Kasir**: Mempercepat checkout dengan *barcode scanner* per satuan, parkir keranjang (`Hold Cart`), dan pencetakan struk thermal 80mm.
* **Akurasi Keuangan & Pajak**: Pemisahan PPN otomatis, laporan omzet POS vs Online, estimasi laba kotor berbasis snapshot HPP, valuasi persediaan, deteksi stok mati (*dead-stock*), dan ekspor Excel `.xlsx` siap audit.
* **Peningkatan Penjualan & Retensi**: Kanal belanja online 24/7, fitur **Pesan Lagi (1-Click Reorder)** untuk pelanggan warung rutin, voucher diskon/gratis ongkir, serta poin member yang berlaku lintas kasir fisik dan belanja online.
* **Pengendalian Risiko Fraud**: Proteksi diskon/void/retur dengan **PIN Supervisor sekali pakai (single-use JTI)**, rekonsiliasi laci shift kasir, dan jejak **Audit Log** lengkap yang dapat diekspor ke Excel.

---

## 2. Acuan Project Charter (Ruang Lingkup, Stakeholder & Aturan Inti)

### 2.1 Pemangku Kepentingan & Pengguna (Stakeholders)

| Peran | Deskripsi & Hak Utama |
| :--- | :--- |
| **Owner (Pemilik Toko)** | Akses penuh lintas seluruh cabang: kebijakan toko, pajak PPN, batas diskon kasir, pengaturan cabang/GPS/tarif ongkir, staf & PIN Supervisor, promo/loyalitas, laporan laba, ekspor Excel, dan Audit Log. |
| **Admin (Kepala Toko)** | Pengelolaan operasional harian lintas cabang yang diizinkan: produk, stok, transfer antar cabang, supplier, PO, pesanan online, promo, shift, retur/void, dan laporan (tidak dapat mengubah akun Owner atau kebijakan inti tenant). |
| **Cashier (Kasir)** | Terkunci pada cabang penugasan: transaksi kasir POS (wajib perangkat terdaftar), buka/tutup shift & rekonsiliasi laci, manajemen pelanggan, proses pesanan online, dan chat pelanggan. Diskon di atas batas wajib otorisasi PIN Supervisor. |
| **Stock Keeper (Petugas Gudang)** | Terkunci pada cabang penugasan: pengelolaan produk, mutasi stok, stock opname, penerimaan PO, pengiriman/penerimaan transfer cabang, dan penyiapan pesanan online (tidak dapat mengubah status pembayaran atau membuka laporan laba). |
| **Konsumen / Pemilik Warung** | Mengakses direktori `/shop` dan etalase `/shop/[tenantSlug]` tanpa akun maupun dengan Akun Pembeli (login No. WhatsApp terisolasi): kelola Buku Alamat + Pin GPS, belanja grosir, klaim voucher & tukar poin, bayar QRIS/VA/COD, lacak pesanan, chat toko, beri ulasan, dan *1-Click Reorder*. |

### 2.2 Keputusan Bisnis & Aturan Inti (Scope Boundaries & Invariants)
Seluruh pengembangan mematuhi batasan ruang lingkup berikut:
1. **Modul Kasbon / Piutang DIHAPUS Permanen (Out of Scope)**
   * Seluruh tabel dan kolom kasbon/piutang dihapus permanen sejak migrasi `20261126095000_remove_kasbon_module`.
   * Metode pembayaran resmi hanya **`CASH`**, **`TRANSFER`**, dan **`QRIS`** (mendukung *split payment* di POS serta QRIS Dinamis & Virtual Account BCA/BRI/BNI/Mandiri di O2O).
   * Modul Pelanggan (`/customers`) aktif sebagai direktori member, integrasi WhatsApp, saldo poin loyalitas, dan riwayat belanja.
2. **Ekspor Laporan Wajib Excel Murni (`.xlsx`)**
   * Menggunakan `exceljs` menghasilkan file OOXML `.xlsx` asli (bukan CSV/HTML-xls) dengan format Rupiah `"Rp "#,##0`, *freeze pane*, *auto-filter*, dan batas pengamanan memori 15.000 baris transaksi per ekspor.
3. **Presisi Keuangan Mutlak (`decimal.js`)**
   * Seluruh perhitungan harga, diskon, PPN, ongkir, HPP, laba, kembalian, dan konversi multi-satuan menggunakan `decimal.js` (nol aritmetika *floating-point* JavaScript).
4. **Otoritas Harga & Stok di Server**
   * Server tidak pernah mempercayai nominal harga, diskon, atau jarak dari *client*. Semua dihitung ulang secara otoritatif dari database saat checkout lalu disimpan sebagai *snapshot* transaksi.
5. **Standar Zona Waktu (`Asia/Jakarta` / WIB)**
   * Database menyimpan timestamp dalam UTC (`nowUtc()`), sedangkan nomor struk, nomor pesanan, batas harian laporan, dan tampilan UI selalu dikonversi ke WIB (`Asia/Jakarta`).
6. **Dual-Mode Payment Gateway & Peta Tanpa Biaya API Wajib**
   * Payment gateway mendukung mode **`MOCK`** (simulator QRIS & VA lokal untuk pengembangan/demo) dan mode **`MIDTRANS`** (Core API QRIS & VA Sandbox/Produksi + verifikasi webhook SHA-512).
   * Fitur lokasi GPS memanfaatkan browser native Geolocation API, rumus Haversine lokal, pratinjau OpenStreetMap, dan tautan navigasi Google Maps tanpa ketergantungan API key peta berbayar.
7. **Bahasa & Standar Antarmuka**
   * Seluruh label, pesan validasi, dan salinan UI menggunakan Bahasa Indonesia formal yang mudah dipahami pengguna harian, dengan tema visual **Nusantara Ledger** (Tailwind CSS v4, kontras WCAG AA, target sentuh minimal 40-44px, responsif HP hingga desktop).

---

## 3. Matriks Modul & Fitur Lengkap (Deliverables)

### A. Operasional Kasir & Toko Fisik (POS)
* **Kasir POS (`/pos`)**: Scan *barcode* per satuan (`F2`), input desimal untuk produk timbangan (`Kg`/`Gram`), harga grosir bertingkat otomatis dengan indikator hemat, *Split Payment*, tombol nominal cepat, pajak PPN opsional, diskon per item/nota dengan batas peran kasir + **Otorisasi PIN Supervisor (6 digit, single-use JTI)**, parkir keranjang (`Hold Cart`, `F8`), pemilih & tambah cepat pelanggan, serta cetak **Struk Thermal 80mm** dengan kop struk dinamis per cabang.
* **Mode Offline-First & Sinkronisasi**: Katalog, pelanggan, dan antrean transaksi tersimpan di IndexedDB (`src/features/sync/offline-db.ts`), sinkronisasi delta cursor (`/api/sync/pull` & `/api/sync/push`), idempotensi `SyncReceipt`, serta deteksi & resolusi **Selisih Harga Offline (`PRICE_DRIFT`)**.
* **Shift Kasir & Rekonsiliasi Laci (`/shifts`)**: Buka shift dengan modal awal, catat kas masuk/keluar operasional (`CASH_IN`/`CASH_OUT`), integrasi otomatis penjualan & retur tunai, hitung uang fisik vs ekspektasi sistem saat tutup shift, dan cetak Laporan Tutup Shift Thermal 80mm.
* **Void & Retur Sebagian**: Pembatalan penuh (`VOID`) dan retur sebagian per item (`PARTIAL_RETURN`) dengan pengembalian stok atomik, pengembalian poin loyalitas proporsional, serta penyesuaian ekspektasi laci kasir.
* **Perangkat Kasir (`/devices`)**: Registrasi & *binding* terminal kasir per cabang (`deviceCode` unik per cabang) dan pemantauan status aktif perangkat (`lastSeenAt`).

### B. Katalog, Inventaris & Rantai Pasok (Supply Chain)
* **Katalog Multi-Satuan & Harga Grosir (`/products`)**: Multi-satuan (`ProductUnit` + `factorToBase` + barcode per satuan), harga grosir bertingkat global atau khusus cabang (`ProductPriceTier`), upload foto produk (validasi *magic bytes* JPG/PNG/WEBP maks. 2 MB), toggle visibilitas online, kartu stok per barang, dan pembaruan HPP otomatis (*Moving Average*).
* **Stock Opname Fisik (`/inventory/opname`)**: Buat sesi opname (`DRAFT`), input jumlah fisik, tinjau selisih kuantitas & nilai rupiah, dan selesaikan (`COMPLETED`) dengan penyesuaian stok atomik + `AuditLog` + `SyncChange`.
* **Transfer Stok Antar Cabang 2-Tahap (`/transfers`)**: Pengiriman stok lintas cabang (`IN_TRANSIT` -> `RECEIVED` / `CANCELLED`), pemotongan stok cabang asal saat kirim, penambahan stok cabang tujuan saat diterima (atau pengembalian saat batal), dilengkapi **Surat Jalan siap cetak**.
* **Direktori Supplier (`/suppliers`) & Purchase Order (`/purchases`)**: CRUD pemasok (nama, kontak, alamat, termin pembayaran), pembuatan PO multi-item, **penerimaan barang bertahap (*partial receiving*)** dengan pembaruan HPP *Moving Average* otomatis, serta dokumen **PO siap cetak**.

### C. Ekosistem Belanja Online O2O Hyperlocal (Setara KlikIndomaret / Alfagift)
* **Direktori Toko Publik (`/shop`) & Etalase per Toko (`/shop/[tenantSlug]`)**: Jelajah toko aktif online dengan filter kota/pencarian, katalog real-time berbasis stok tersedia (`qtyOnHand - reservedQty`), filter produk favorit/grosir/tersedia, strip promo voucher aktif, lencana rating ulasan toko, serta QR Code etalase siap cetak di toko fisik.
* **Geo-Location, Deteksi Cabang Terdekat & Ongkir Berbasis Jarak (Sub-Fase 2D)**:
  * Komponen `LocationPinPicker` (tombol **Gunakan Lokasi GPS Saya**, input koordinat manual, pratinjau peta OpenStreetMap, tautan Google Maps).
  * Pengaturan titik GPS cabang, tarif tambahan ongkir per km (`deliveryFeePerKm`), dan batas radius antar maksimal (`maxDeliveryRadiusKm`).
  * Deteksi otomatis **Cabang Terdekat** menggunakan rumus **Haversine** di etalase dengan tampilan jarak per cabang.
  * Perhitungan ongkir dinamis `Ongkir Dasar + (Jarak Km x Tarif/Km)` (tetap mendukung ongkir flat dan ambang gratis ongkir), blokir otomatis jika lokasi pembeli di luar radius antar, serta tombol **Buka Peta / Rute Kurir** di `/orders` dan `/track/[orderNumber]`.
* **Akun Pembeli Terisolasi (`/shop/login`, `/shop/register`, `/shop/account`, `/shop/orders`)**: Autentikasi cookie terpisah berbasis No. WhatsApp (`grosir_consumer_session` + `tokenVersion`), **Buku Alamat** dengan pin GPS, riwayat pesanan, **Pesan Lagi (1-Click Reorder)**, pembatalan mandiri untuk pesanan `NEW`, daftar produk favorit (wishlist), dan saldo poin loyalitas per toko.
* **Promo Voucher & Loyalitas Omnichannel (`/promos`)**: Pembuatan voucher (`PERCENTAGE`, `FIXED_AMOUNT`, `FREE_DELIVERY`) dengan masa berlaku, minimal belanja, kuota penggunaan atomik, dan visibilitas publik/privat; perolehan & penukaran poin loyalitas (`LoyaltyPointLedger`) yang terintegrasi penuh antara transaksi POS fisik dan pesanan online (termasuk pembalikan poin saat batal/void).
* **Fulfillment Lengkap, Slot Kirim, Bukti Foto, Ulasan & PWA Push**:
  * Pilihan layanan **Antar Kurir Toko** (dengan slot waktu: Instan/Pagi/Siang/Sore) atau **Ambil di Toko (Pickup)**.
  * Dashboard pesanan masuk (`/orders`) dengan alur `NEW -> CONFIRMED (reserve stok) -> PREPARING -> OUT_FOR_DELIVERY / READY_FOR_PICKUP -> COMPLETED (konversi atomik ke Sale & Shift Kasir)`.
  * Unggah & lihat **Foto Bukti Pengiriman** oleh kurir/staf toko, formulir **Ulasan & Rating Bintang 1-5** setelah pesanan selesai, dan notifikasi status PWA (`public/sw.js` + `PushSubscription`).
* **Pembayaran Digital Dual-Mode & Auto-Expire (Sub-Fase 2C)**:
  * Penerbitan tagihan **QRIS Dinamis** (QR visual siap pindai) dan **Virtual Account** (`VA_BCA`, `VA_BRI`, `VA_BNI`, `VA_MANDIRI`) dengan hitung mundur kedaluwarsa (`DigitalPaymentPanel`).
  * Mode `MOCK` (simulator bayar lunas/kedaluwarsa lokal untuk dev & demo) dan mode `MIDTRANS` (Core API + verifikasi tanda tangan webhook SHA-512 `timingSafeEqual` di `/api/webhooks/payments/midtrans`).
  * Pembatalan otomatis pesanan kadaluwarsa melalui endpoint cron (`/api/cron/expire-orders`) dan *lazy auto-expire sweep* agar stok/voucher/poin segera dilepas.
* **Chat Internal Toko <-> Pelanggan (`/chat` & Drawer Etalase/Lacak)**: Komunikasi dua arah per pesanan atau pertanyaan umum toko dengan indikator pesan belum dibaca (*unread badge*) tanpa harus keluar aplikasi.

### D. Pelaporan, Analitik & Tata Kelola (Governance)
* **Laporan Penjualan, Keuangan & Persediaan (`/reports`)**:
  * Filter tanggal WIB (maks. 366 hari) dan cakupan **Cabang Aktif** atau **Semua Cabang**.
  * Breakdown omzet **POS Fisik vs Online O2O**, pemisahan total **PPN**, KPI Omzet Bersih, Estimasi HPP, Estimasi Laba Kotor & Margin %, tren harian, breakdown metode bayar, produk terlaris, performa kasir, dan detail transaksi + pratinjau struk.
  * **Analitik Valuasi Persediaan & Stok Mati (*Dead-Stock*)**: menghitung total nilai modal stok di gudang dan daftar produk tidak terjual pada periode laporan.
  * **Ekspor Excel Murni (`.xlsx`)**: workbook multi-sheet terformat rapi dengan pengaman batas 15.000 baris.
* **Audit Log Viewer (`/audit-logs`)**: Penelusuran seluruh aktivitas kritikal (filter tanggal WIB, aksi, entitas, pencarian, pratinjau metadata JSON) + **Ekspor Audit Log ke Excel (`.xlsx`)**.
* **Pengaturan Multi-Outlet & Staf (`/settings`)**: 3 tab terstruktur (Profil & Kebijakan Toko termasuk PPN, batas diskon kasir, dan konfigurasi poin loyalitas; Manajemen Cabang + Etalase Online + GPS & Tarif Ongkir per Km; Manajemen Staf RBAC + PIN Supervisor).

---

## 4. Arsitektur Teknis & Tech Stack

### 4.1 Tech Stack

| Kategori | Teknologi | Versi |
| :--- | :--- | :--- |
| **Framework & Runtime** | Next.js (App Router) + React + TypeScript | Next `15.3.1`, React `19.0.0`, TS `5` |
| **UI & Styling** | Tailwind CSS v4 + `lucide-react` | Tailwind `^4`, Lucide `^1.79.0` |
| **ORM & Database** | Prisma ORM (MySQL Dev / siap PostgreSQL Prod) | Prisma `6.6.0` |
| **Keamanan & Auth** | JWT HS256 (`jose`) + HTTP-Only Cookie + `bcryptjs` | `jose ^6.2.18`, `bcryptjs ^3.0.3` |
| **Validasi & Presisi** | `zod` + `decimal.js` + `uuid` | `zod 3.24.2`, `decimal.js 10.5.0` |
| **Laporan & QR** | `exceljs` (OOXML `.xlsx`) + `qrcode` | `exceljs ^4.4.0`, `qrcode ^1.5.4` |
| **Pengujian Otomatis** | Vitest | `vitest ^4.1.12` |

### 4.2 Pola Arsitektur Berlapis
Proyek menerapkan pemisahan tanggung jawab (*layered architecture*) yang konsisten:
`src/types/*` (DTO & Enum) -> `src/features/*` (Zod Schemas & Pure Domain Logic) -> `src/server/repositories/*` (Prisma Transactions & Atomic Locking) -> `src/server/services/*` (Business Rules & RBAC) -> `src/app/api/**/route.ts` (HTTP Boundary & Rate Limit) -> `src/app/**/page.tsx` & `src/components/*` (UI Client).

### 4.3 Ringkasan Skema Database (43 Model Aktif)

| Domain | Model Prisma | Jumlah | Fungsi Utama |
| :--- | :--- | :---: | :--- |
| **Tenant, Outlet & Akses** | `Tenant`, `Store`, `AppUser`, `TenantMember`, `Device`, `UsedSupervisorToken` | 6 | Multi-tenant, multi-outlet + GPS/ongkir, RBAC 4 peran, terminal kasir, proteksi JTI PIN Supervisor. |
| **Katalog & Harga** | `Product`, `ProductUnit`, `ProductPriceTier` | 3 | Multi-satuan (`factorToBase`), barcode per satuan, harga grosir bertingkat. |
| **Inventaris & Opname** | `StockBalance`, `StockMovement`, `StockOpname`, `StockOpnameItem` | 4 | Saldo per cabang (`qtyOnHand`, `reservedQty`, `version`), ledger mutasi, dan stock opname fisik. |
| **Rantai Pasok (Supply Chain)** | `StockTransfer`, `StockTransferItem`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem` | 5 | Transfer stok 2-tahap antar cabang, direktori supplier, dan Purchase Order dengan penerimaan bertahap. |
| **Penjualan, Retur & Shift** | `Sale`, `SaleItem`, `SalePayment`, `SaleReturn`, `SaleReturnItem`, `CashierShift`, `ShiftCashMovement` | 7 | Transaksi POS/Online, snapshot harga/HPP/PPN, *split payment*, retur sebagian, dan rekonsiliasi shift kasir. |
| **Pelanggan, Promo & Loyalitas** | `Customer`, `PromoVoucher`, `LoyaltyPointLedger`, `ConsumerFavorite` | 4 | Direktori member, voucher promo atomik, buku besar poin omnichannel, dan produk favorit. |
| **O2O, Pembeli & Fulfillment** | `OnlineOrder`, `OnlineOrderItem`, `ConsumerAccount`, `ConsumerAddress`, `OrderReview`, `PushSubscription`, `PaymentTransaction` | 7 | Pesanan online + koordinat/jarak/slot/bukti kirim, akun pembeli & buku alamat GPS, ulasan bintang, PWA push, dan transaksi pembayaran digital QRIS/VA. |
| **Chat Internal** | `ChatThread`, `ChatMessage` | 2 | Percakapan dua arah antara toko dan pelanggan terkait etalase/pesanan. |
| **SaaS Wallet, Sync & Audit** | `TenantWallet`, `WalletTransaction`, `SyncReceipt`, `SyncChange`, `AuditLog` | 5 | Fondasi kredit pay-as-you-go, idempotensi offline, delta sync cursor, dan jejak audit sistem. |

---

## 5. Keamanan, Kepatuhan & Hak Akses (RBAC)

### 5.1 Kontrol Keamanan Aplikasi
* **Isolasi Multi-Tenant & Cabang**: Seluruh query operasional dibatasi oleh `tenantId` dan `storeId` dari sesi yang diverifikasi ulang ke database (`src/server/auth/guard.ts`).
* **CSRF Origin Protection**: Middleware (`src/middleware.ts` & `src/server/auth/csrf.ts`) memvalidasi header `Origin`/`Referer` pada seluruh request mutasi (`POST`/`PUT`/`PATCH`/`DELETE`), dengan pengecualian aman untuk webhook eksternal terverifikasi tanda tangan.
* **Pencabutan Sesi Instan (`tokenVersion`)**: Perubahan kata sandi staf maupun konsumen menaikkan `tokenVersion`, langsung mencabut sesi perangkat lain.
* **Single-Use Supervisor Token (JTI)**: Otorisasi diskon kasir mencatat `jti` di `UsedSupervisorToken` secara atomik agar token tidak dapat dipakai ulang (*anti-replay*).
* **Verifikasi Webhook Payment Gateway**: `/api/webhooks/payments/midtrans` memvalidasi `signature_key` SHA-512 menggunakan `crypto.timingSafeEqual`.
* **Perlindungan Privasi Pelacakan Publik**: Endpoint `/api/public/orders/[orderNumber]` menyamarkan nama, nomor telepon, alamat, foto bukti kirim, dan koordinat GPS (`maskSensitive: true`) jika diakses tanpa `publicToken` valid atau sesi pembeli pemilik pesanan.
* **HTTP Security Headers & Rate Limiting**: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` produksi di `next.config.ts`, serta rate limiting pada login, registrasi, ubah sandi, checkout publik, dan pelacakan pesanan.

### 5.2 Matriks Hak Akses (RBAC)

| Modul / Kemampuan | `OWNER` | `ADMIN` | `CASHIER` | `STOCK_KEEPER` |
| :--- | :---: | :---: | :---: | :---: |
| **Dashboard (`/dashboard`)** | Ya | Ya | Ya | Ya |
| **Pindah Cabang (*Store Switcher*)** | Ya | Ya | Tidak *(1 cabang)* | Tidak *(1 cabang)* |
| **Kasir POS (`/pos`) & Shift (`/shifts`)** | Ya | Ya | Ya | Baca saja |
| **Void & Retur Barang** | Ya | Ya | Tidak | Tidak |
| **Produk, Mutasi Stok & Opname (`/products`, `/inventory/opname`)** | Ya | Ya | Baca katalog | Ya |
| **Transfer Cabang, Supplier & PO (`/transfers`, `/suppliers`, `/purchases`)** | Ya | Ya | Tidak | Ya *(sesuai cabang)* |
| **Pesanan Online (`/orders`) & Chat (`/chat`)** | Ya | Ya | Ya | Penyiapan stok saja |
| **Pelanggan (`/customers`)** | Ya | Ya | Ya | Baca saja |
| **Promo & Voucher (`/promos`)** | Ya | Ya | Tidak | Tidak |
| **Laporan & Ekspor Excel (`/reports`)** | Ya | Ya | Tidak | Tidak |
| **Audit Log & Ekspor Excel (`/audit-logs`)** | Ya | Ya | Tidak | Tidak |
| **Manajemen Cabang, Perangkat & Staf (`/settings`, `/devices`)** | Ya | Ya *(non-Owner)* | Ikat perangkat saja | Ikat perangkat saja |
| **Kebijakan Inti Toko, Pajak PPN & Loyalitas** | Ya | Baca saja | Tidak | Tidak |

---

## 6. Skalabilitas & Kesiapan Performa (100+ Pengguna Bersamaan)

Sistem telah dioptimalkan agar stabil menangani **100+ pengguna aktif bersamaan** (kombinasi kasir, admin, dan konsumen O2O):
1. **Endpoint Agregasi Polling (`/api/store/alerts-summary`)**: Menggabungkan penghitungan badge pesanan online baru dan pesan chat belum dibaca dalam 1 panggilan paralel ringan dengan jeda polling 20 detik (jeda otomatis saat tab tidak aktif).
2. **Auth Guard Hemat Query (`guard.ts`)**: Menggunakan `select` kolom minimal, query paralel untuk pengecekan perangkat, serta `requireLightweightStoreAuth` untuk rute polling frekuensi tinggi.
3. **Optimistic Locking & Automatic Retry (`src/lib/retry.ts`)**: Mencegah *race condition* dan stok minus saat banyak kasir & pembeli online bertransaksi pada produk yang sama secara bersamaan.
4. **Composite Database Indexes**: Indeks komposit terpasang pada `Sale`, `OnlineOrder`, `StockMovement`, `AuditLog`, `PaymentTransaction`, dan `ChatThread`.
5. **Pengaman Memori Ekspor Excel**: Pembatasan tegas maksimal 15.000 baris transaksi per unduhan `.xlsx` agar tidak memicu *Out-Of-Memory* di server.
6. **Health Check & Pool Monitoring (`/api/health`)**: Memantau konektivitas database beserta `dbLatencyMs` serta panduan parameter `connection_limit` pada `.env.example`.

---

## 7. Riwayat Milestone & Fase Penyelesaian (Acuan Project Charter)

| Fase / Sub-Fase | Fokus Deliverables | Migrasi Prisma Utama | Status |
| :--- | :--- | :--- | :---: |
| **Fase 1-4** | Fondasi multi-tenant, auth JWT/RBAC, perangkat kasir, katalog multi-satuan & tier grosir, kasir POS atomik & struk 80mm. | `20261124033502_init_foundation` | Selesai |
| **Fase 5-7** | Penghapusan permanen Kasbon, direktori Pelanggan, manajemen multi-cabang & staf, laporan laba & ekspor Excel `.xlsx`. | `20261126095000_remove_kasbon_module` | Selesai |
| **Fase 8-9** | Offline-First Sync Engine (IndexedDB), PWA, Audit Log Viewer, Rate Limiting, & suite Vitest. | *(Integrasi aplikasi & indeks)* | Selesai |
| **Fase 10-12** | Shift Kasir & rekonsiliasi laci, Hold Cart, Retur Sebagian, Optimistic Locking + Retry, Price Drift, Moving Average HPP, Transfer awal, Demo Seeder. | `20261130052500_add_cashier_shifts_and_sale_returns` s.d. `20261201100500_scope_device_code_per_store` | Selesai |
| **Fase O2O-A & O2O-B** | Etalase online `/shop/[tenantSlug]`, direktori `/shop`, upload foto produk, dashboard `/orders`, Akun Konsumen, Buku Alamat, 1-Click Reorder, & Mobile App Shell. | `20261201133000_add_o2o_storefront_and_orders`, `20261201150000_add_consumer_accounts_and_addresses` | Selesai |
| **Hardening & Skala (0C)** | Indeks komposit performa, `tokenVersion` revocation, CSRF Origin, single-use Supervisor JTI, chat internal toko-pelanggan, optimasi 100+ concurrent users. | `20261202054759` s.d. `20261206000932_add_store_chat` | Selesai |
| **Tahap 1A & 1B** | Pajak PPN opsional, kebijakan batas diskon kasir + PIN Supervisor, dan modul Stock Opname fisik (`/inventory/opname`). | `20261205180628_phase1a_tax_and_cashier_discount_policy`, `20261205182156_phase1b_stock_opname` | Selesai |
| **Tahap 1C** | Transfer stok 2-tahap (`IN_TRANSIT` + Surat Jalan), Direktori Supplier (`/suppliers`), & Purchase Order (`/purchases`) dengan penerimaan bertahap + cetak PO. | `20261206183254_phase1c_transfers_suppliers_purchases` | Selesai |
| **Tahap 1D** | Laporan breakdown POS vs Online, pemisahan PPN, analitik valuasi persediaan & *dead-stock* + ekspor Excel, serta ekspor Excel Audit Log. | *(Agregasi & builder ExcelJS)* | Selesai |
| **Tahap 2A** | Promo Voucher (`/promos`), Poin Loyalitas Omnichannel (POS + Online), & Wishlist/Produk Favorit konsumen. | `20261206185428_phase2a_promos_loyalty_favorites` | Selesai |
| **Tahap 2B** | Slot waktu pengiriman, upload Foto Bukti Kirim, Ulasan & Rating Bintang 1-5, serta Notifikasi Push PWA (`sw.js`). | `20261206191308_phase2b_slots_proof_reviews_push` | Selesai |
| **Tahap 2C** | Payment Gateway Dual-Mode (`MOCK` + `MIDTRANS` QRIS Dinamis & VA BCA/BRI/BNI/Mandiri), webhook SHA-512, dan Auto-Expire pesanan. | `20261207040636_phase2c_payment_gateway_and_expiry` | Selesai |
| **Tahap 2D** | Koordinat GPS cabang & alamat, deteksi cabang terdekat (Haversine), ongkir berbasis jarak per km, batas radius antar, & tautan rute kurir. | `20261207041919_phase2d_geo_coordinates_and_distance_fee` | Selesai |

---

## 8. Risiko Utama & Strategi Mitigasi (Risk Register)

| Risiko | Dampak | Mitigasi yang Sudah Diterapkan |
| :--- | :---: | :--- |
| **Koneksi internet toko terputus saat jam ramai** | Tinggi | Mode *offline-first* IndexedDB pada POS + sinkronisasi antrean otomatis + resolusi *Price Drift*. |
| **Bentrok stok (*overselling*) antara kasir fisik & pesanan online** | Tinggi | Mekanisme `reservedQty` saat pesanan dikonfirmasi + *Optimistic Locking* (`version`) & *transaction retry*. |
| **Penyalahgunaan diskon/void oleh staf** | Sedang | RBAC ketat, batas diskon kasir per tenant, otorisasi PIN Supervisor 6 digit sekali pakai (JTI), dan Audit Log lengkap. |
| **Pesanan online tidak dibayar menahan stok terlalu lama** | Sedang | `paymentExpiresAt` + *lazy auto-expire sweep* & endpoint cron `/api/cron/expire-orders` yang otomatis mengembalikan stok/kuota voucher/poin. |
| **Kegagalan integrasi Payment Gateway saat pengembangan lokal** | Rendah | Arsitektur dual-mode `PAYMENT_PROVIDER="MOCK"` untuk simulasi penuh lokal dan switch instan ke `"MIDTRANS"` saat produksi. |
| **Transisi database dev (MySQL) ke cloud produksi (PostgreSQL)** | Sedang | Seluruh skema dikelola via Prisma ORM dengan template koneksi PostgreSQL/PgBouncer siap pakai di `.env.example`. |

---

## 9. Panduan Instalasi, Konfigurasi & Verifikasi Lokal

### Prasyarat
* Node.js 20+
* MySQL / MariaDB lokal (misal XAMPP pada `127.0.0.1:3306`) dengan database `grosir_pos`.

### Konfigurasi `.env`
Salin `.env.example` menjadi `.env` dan sesuaikan variabel berikut:
```env
NODE_ENV="development"
APP_TIMEZONE="Asia/Jakarta"
AUTH_SECRET="ganti-dengan-secret-minimal-32-karakter-acak"
DATABASE_URL="mysql://root:@127.0.0.1:3306/grosir_pos?connection_limit=20&pool_timeout=15"

# Payment Gateway Dual-Mode (MOCK untuk lokal/demo, MIDTRANS untuk sandbox/produksi)
PAYMENT_PROVIDER="MOCK"
# MIDTRANS_IS_PRODUCTION="false"
# MIDTRANS_SERVER_KEY="SB-Mid-server-xxxxxxxxxxxxxxxx"
# MIDTRANS_CLIENT_KEY="SB-Mid-client-xxxxxxxxxxxxxxxx"
# CRON_SECRET="token-acak-untuk-cron-auto-expire"
```

### Perintah Pengembangan & Pengujian
```bash
# 1. Install dependensi
npm install

# 2. Validasi skema & generate Prisma Client
npm run db:validate
npm run db:generate

# 3. Terapkan seluruh 20 migrasi ke database lokal
npx prisma migrate deploy

# 4. Jalankan server development (http://localhost:3000)
npm run dev

# 5. (Opsional) Buat data demo terisolasi untuk presentasi klien
# Login Owner Demo: demo.owner@grosirpos.id | Password: Demo1234!
npm run db:seed:demo

# 6. Verifikasi kualitas penuh (29 file test / 181 tes, TypeScript, ESLint, Build)
npm test
npx tsc --noEmit
npm run lint
npm run build
```

---

## 10. Rencana Deployment Produksi & Pengembangan Masa Depan

### A. Tahap Go-Live Produksi (Next Immediate Step)
1. **Infrastruktur Cloud & Database**: Migrasi ke PostgreSQL terkelola (Supabase/Neon dengan PgBouncer), hosting Next.js (VPS + Nginx/HTTPS atau Vercel), dan konfigurasi `TRUST_PROXY="true"` jika berada di balik reverse proxy.
2. **Aktivasi Payment Gateway Produksi**: Daftar akun Midtrans, atur `PAYMENT_PROVIDER="MIDTRANS"`, isi `MIDTRANS_SERVER_KEY`/`MIDTRANS_CLIENT_KEY`, daftarkan URL webhook `/api/webhooks/payments/midtrans`, dan jadwalkan cron job pemanggil `/api/cron/expire-orders`.
3. **Storage Media Cloud**: Pindahkan penyimpanan upload foto produk & bukti pengiriman dari disk lokal ke S3 / Cloudflare R2 untuk deployment multi-instance.

### B. Ekspansi Tahap 3 (Pasca Go-Live)
* **Notifikasi WhatsApp Otomatis Berbasis `TenantWallet`**: Integrasi penyedia WA API (Fonnte/Wablas/Official Meta API) dengan pemotongan saldo kredit otomatis menggunakan tabel `TenantWallet` & `WalletTransaction` yang telah tersedia.
* **Mode Aplikasi Kurir & Publikasi Mobile Store**: Tampilan khusus kurir untuk daftar antar harian & rekap setoran COD, serta pembungkusan PWA menjadi aplikasi Android/iOS (TWA/Capacitor).
* **Multi-Instance Rate Limiter (Redis)**: Peningkatan *in-memory rate limiter* ke Redis (Upstash) untuk skalabilitas horizontal multi-server.
