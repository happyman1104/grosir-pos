# GrosirPOS — SaaS Point of Sale Retail & Grosir Multi-Outlet

**GrosirPOS** adalah aplikasi **SaaS Point of Sale (POS) multi-tenant** berbasis web yang dirancang khusus untuk operasional toko kelontong, agen sembako, dan grosir multi-cabang di Indonesia.

Dokumen `README.md` ini disusun sebagai **dokumen acuan utama (*single source of truth*)** bagi developer maupun **Gemini AI** pada sesi pengembangan berikutnya agar konteks arsitektur, keputusan bisnis, progres tiap fase, dan konvensi kode tetap terjaga konsisten.

---

## 1. Keputusan Bisnis & Aturan Inti

Sebelum melanjutkan pengembangan ke fase berikutnya, patuhi keputusan yang telah ditetapkan pemilik proyek:

1. **Modul Kasbon / Piutang DIHAPUS Permanen**
   * Tabel `customer_payments`, `payment_allocations`, `customer_ledger_entries`, kolom `sales.kasbonTotal`, `customers.creditLimit`, dan `customers.currentDebt` telah dihapus melalui migrasi `20261126095000_remove_kasbon_module`.
   * Metode pembayaran resmi hanya: **`CASH`**, **`TRANSFER`**, dan **`QRIS`** (mendukung *split payment*).
   * **Modul Pelanggan (`/customers`) TETAP AKTIF** sebagai direktori member/pelanggan, kontak WhatsApp, pemilih pelanggan di kasir POS, dan riwayat belanja.
2. **Ekspor Laporan Wajib Excel Murni (`.xlsx`)**
   * Ekspor laporan tidak menggunakan CSV atau HTML-xls, melainkan **file OOXML `.xlsx` asli** menggunakan library `exceljs` dengan format mata uang `"Rp "#,##0`, header berwarna, *freeze pane*, *auto-filter*, dan 4 worksheet terstruktur.
3. **Presisi Keuangan & Konversi Satuan**
   * Seluruh kalkulasi harga, diskon, HPP, laba, kembalian, dan konversi multi-satuan **wajib menggunakan `decimal.js`** (hindari aritmetika *floating-point* JavaScript).
4. **Otoritas Harga di Server & Snapshot Transaksi**
   * Server tidak pernah mempercayai nominal/harga dari client. Saat checkout (`/api/sales`), server menghitung ulang harga efektif (termasuk *wholesale price tier*), konversi `qtyBase`, dan `costPriceSnapshot` (`costPrice × factorToBase`) dari database lalu menyimpannya sebagai *snapshot* pada `SaleItem`.
5. **Zona Waktu (`Asia/Jakarta` / WIB)**
   * Database menyimpan timestamp dalam **UTC** (`nowUtc()`), sedangkan penomoran struk (`YYYYMMDD`), tampilan waktu UI, dan batas harian laporan (`00:00:00+07:00` s/d `23:59:59.999+07:00`) selalu menggunakan zona waktu **`Asia/Jakarta`** melalui helper di `src/lib/date.ts`.
6. **Isolasi Multi-Tenant, RBAC & Auditabilitas**
   * Semua query wajib terisolasi berdasarkan `tenantId` (dan `storeId` untuk data operasional cabang).
   * Sesi JWT cookie diverifikasi ulang terhadap database pada setiap request melalui `getVerifiedAuthContext()` / `requireAuthContext()` (`src/server/auth/guard.ts`).
   * Aksi kritikal dicatat di `AuditLog`; mutasi master/stok menulis `SyncChange`; transaksi POS memakai `SyncReceipt` berbasis `operationId` UUID untuk idempotensi (mencegah transaksi ganda).
7. **Bahasa & Gaya UI**
   * Seluruh label, pesan validasi, dan copy antarmuka menggunakan **Bahasa Indonesia**.
   * Desain memakai Tailwind CSS v4 dengan palet `slate` + `emerald`, kartu `rounded-2xl`, serta tombol ramah layar sentuh (`min-h-10` s/d `min-h-12`).

---

## 2. Tech Stack

| Kategori | Teknologi | Versi |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router) + React + TypeScript | Next `15.3.1`, React `19`, TS `5` |
| **Styling & Ikon** | Tailwind CSS v4 + `lucide-react` | Tailwind `^4`, Lucide `^1.79.0` |
| **ORM & Database** | Prisma ORM (MySQL Dev / siap PostgreSQL Prod) | Prisma `6.6.0` |
| **Autentikasi** | JWT HS256 (`jose`) + Cookie HTTP-Only + `bcryptjs` | `jose ^6.2.18`, `bcryptjs ^3.0.3` |
| **Validasi & Presisi** | `zod` + `decimal.js` | `zod 3.24.2`, `decimal.js 10.5.0` |
| **Ekspor Excel** | `exceljs` (pure OOXML `.xlsx`) | `exceljs ^4.4.0` |
| **Pengujian Otomatis** | `vitest` (unit & domain logic tests) | `vitest ^4.1.12` |

---

## 3. Riwayat Progres Per Fase

### ✅ Fase 1 — Fondasi Database & Utilitas Dasar
* Skema Prisma multi-tenant (`prisma/schema.prisma`), migrasi awal `20261124033502_init_foundation`, Prisma Client singleton (`src/infrastructure/database/prisma.ts`), custom error handler (`src/lib/errors.ts`), dan helper zona waktu WIB (`src/lib/date.ts`).

### ✅ Fase 2 — Autentikasi, Multi-Tenant, Switch Cabang & Perangkat Kasir
* Registrasi tenant + outlet utama + owner (`/register`), login (`/login`), logout, dan perpindahan konteks cabang (`/api/auth/switch-context`).
* Middleware proteksi rute (`src/middleware.ts`) dan DB-verified auth guard (`src/server/auth/guard.ts`).
* Manajemen & *binding* terminal kasir (`/devices`, `/api/devices/*`) serta Dashboard operasional (`/dashboard`).

### ✅ Fase 3 — Katalog Produk Multi-Satuan, Harga Grosir & Ledger Stok Atomik
* CRUD produk multi-satuan (`Product`, `ProductUnit` dengan `factorToBase` dan barcode per satuan) serta harga grosir bertingkat (`ProductPriceTier` per satuan & opsional per cabang) di `/products`.
* Penyesuaian stok atomik (`prisma.$transaction`) yang mematuhi kebijakan toko (`ALLOW_NEGATIVE_WITH_FLAG` vs `STRICT_STOCK`), mencatat *append-only ledger* `StockMovement`, `SyncChange`, dan `AuditLog`.
* Kartu stok (riwayat mutasi barang) dan filter cepat (Stok Menipis / Barang Timbangan).

### ✅ Fase 4 — Modul Kasir / Point of Sale (`/pos`) & Mesin Transaksi Penjualan
* Mesin transaksi atomik (`sale.repository.ts` & `sale.service.ts`) dengan:
  * Idempotensi transaksi via `SyncReceipt` (`operationId` UUID).
  * Penomoran struk otomatis `INV-{STORE_CODE}-{YYYYMMDD}-{DEVICE_CODE}-{0001}`.
  * Perhitungan harga grosir & konversi `qtyBase` otoritatif di server, pemotongan stok atomik, serta pembaruan `Device.lastSeenAt`.
  * Fitur pembatalan transaksi (**Void** — khusus `OWNER`/`ADMIN`) yang otomatis mengembalikan stok (`SALE_RETURN`).
* Layar kasir `/pos`: dukungan *barcode scanner* (`F2` + `Enter`, scan barcode satuan seperti *Dus* langsung menambahkan satuan tersebut), input desimal untuk produk timbangan, tampilan badge tier grosir + harga coret, *Split Payment*, tombol nominal cepat, modal **Struk Thermal 80mm** siap cetak (`@media print` di `src/app/globals.css`), serta modal **Riwayat Transaksi Harian**.

### ✅ Fase 5 — Penghapusan Modul Kasbon & Pembangunan Modul Pelanggan (`/customers`)
* Penghapusan bersih seluruh tabel, kolom, enum, logika, dan teks kasbon (`prisma/migrations/20261126095000_remove_kasbon_module/migration.sql`).
* Pembangunan direktori pelanggan `/customers` + API (`/api/customers`, `/api/customers/[customerId]`): auto-generate kode `CUST-0001`, tautan cepat WhatsApp (`wa.me`), agregasi jumlah transaksi & total belanja tanpa N+1 query, dan modal riwayat belanja lintas cabang.
* Integrasi pemilih pelanggan & tombol **+ Baru** (*quick-add* pelanggan langsung di layar kasir `/pos`) sehingga nama pelanggan tercetak di struk.

### ✅ Fase 6 — Manajemen Cabang (Multi-Outlet), Staf (RBAC) & Pengaturan Toko (`/settings`)
* Halaman 3 tab khusus `OWNER` & `ADMIN`:
  1. **Profil & Kebijakan Toko**: edit nama usaha, tipe bisnis (`KELONTONG` / `GROSIR` / `HYBRID`), kontak/alamat, dan kebijakan stok (`ALLOW_NEGATIVE_WITH_FLAG` vs `STRICT_STOCK`, khusus `OWNER`).
  2. **Cabang / Outlet**: daftar cabang, tambah/edit cabang, tetapkan cabang utama, dan pindah cabang langsung (sekaligus perbaikan *reload* bersih pada *Store Switcher* di `WorkspaceHeader.tsx`).
  3. **Staf & Peran (RBAC)**: tambah/edit akun staf, penugasan cabang wajib bagi `CASHIER` & `STOCK_KEEPER`, aktif/nonaktif, dan reset kata sandi opsional.
* Penjagaan keamanan ketat: anti *privilege escalation* (`ADMIN` tidak bisa mengubah/membuat `OWNER`), anti *self-lockout*, proteksi `OWNER` aktif terakhir, proteksi cabang utama & cabang aktif sesi, serta isolasi akun lintas tenant.

### ✅ Fase 7 — Laporan Penjualan, Estimasi Laba & Ekspor Excel Murni (`/reports`)
* Agregasi laporan (`report.repository.ts`, `report.service.ts`) dengan filter rentang tanggal WIB (maks. 366 hari) dan cakupan **Cabang Aktif** vs **Semua Cabang (Gabungan)**.
* Halaman `/reports` (khusus `OWNER` & `ADMIN`): 4 KPI utama (**Omzet Bersih**, **Estimasi Laba Kotor + Margin %**, **Estimasi HPP**, **Transaksi Selesai**), grafik batang tren harian, breakdown metode bayar bersih, tab **Produk Terlaris**, **Performa Kasir**, dan **Detail Transaksi** (dengan pratinjau struk).
* Ekspor **Excel Murni (`.xlsx`)** via `src/server/reports/excel-builder.ts` (`exceljs`) dengan **4 worksheet** (`Ringkasan`, `Tren Harian`, `Produk Terlaris`, `Detail Transaksi`) + pencatatan `AuditLog` (`REPORT_EXPORTED_EXCEL`).

### ✅ Fase 8 — Offline-First Sync Engine & PWA
* Endpoint `/api/sync/pull` (full bootstrap + delta cursor berbasis `SyncChange.cursorSeq`) & `/api/sync/push` (proses batch antrean transaksi offline dengan idempotensi `SyncReceipt`).
* Penyimpanan lokal IndexedDB (`src/features/sync/offline-db.ts`) untuk katalog produk, pelanggan, dan antrean *outbox* transaksi offline + pemotongan stok lokal optimistik + sinkronisasi otomatis saat kembali online (`OfflineOutboxModal.tsx`).
* Dukungan PWA (`public/manifest.json`, `public/sw.js`, `public/icon.svg`, `PwaRegistrar.tsx`).

### ✅ Fase 9 — Audit Log Viewer, Rate Limiting, Vitest & Peningkatan UI/UX
* Halaman `/audit-logs` & `/api/audit-logs` khusus `OWNER`/`ADMIN` untuk menelusuri jejak audit (filter tanggal WIB, aksi, entitas, pencarian, dan pratinjau metadata JSON).
* Rate limiting autentikasi (`src/server/auth/rate-limit.ts`) pada `/api/auth/login` dan `/api/auth/register`.
* Automated unit tests menggunakan **Vitest** (`tests/*.test.ts`) yang mencakup harga grosir, kalkulasi POS, rate limiter, generator Excel `.xlsx`, skema validasi, sinkronisasi offline, rekonsiliasi shift, dan retur sebagian.
* Penyempurnaan UI/UX: navigasi 2-tier terkelompok (*Operasional* | *Manajemen*) + drawer mobile, *Setup Checklist* di Dashboard, tab bernomor di `/settings` dengan persistensi URL `?tab=`, shortcut `F2`/`F8`/`F9`, auto-sync nominal QRIS/Transfer, dan toast mengambang di POS.

### ✅ Fase 10 (Paket 1) — Operasional Kasir Nyata (Shift Kasir, Parkir Keranjang & Retur Sebagian)
* **Shift Kasir & Rekonsiliasi Laci (`/shifts`, `/api/shifts/*`)**: Buka shift + modal awal, catat kas masuk/keluar operasional (`CASH_IN`/`CASH_OUT`), kaitkan otomatis transaksi & retur tunai ke shift aktif, tutup shift + hitung uang fisik vs ekspektasi sistem (selisih otomatis), dan cetak **Laporan Tutup Shift Thermal 80mm**.
* **Hold / Parkir Keranjang di `/pos`**: Simpan sementara keranjang pembeli grosir (`F8` / tombol **Parkir**), layani pembeli lain, dan lanjutkan dalam 1 klik dengan proteksi *auto-swap* agar keranjang aktif tidak hilang.
* **Retur Sebagian (`PARTIAL_RETURN`)**: Retur per item/qty (`POST /api/sales/[saleId]/return`, khusus `OWNER`/`ADMIN`) dengan kalkulasi refund proporsional terhadap diskon transaksi, pengembalian stok atomik (`SALE_RETURN`), pengurangan ekspektasi laci tunai shift, serta sinkronisasi penuh ke Laporan & Ekspor Excel (`.xlsx`). Migrasi: `20261130052500_add_cashier_shifts_and_sale_returns`.

### ✅ Fase 11 (Paket 2) — Keandalan & Keamanan Produksi
* **Optimistic Locking (`version`) + Automatic Transaction Retry** (`src/lib/retry.ts`) pada `StockBalance` di `sale.repository.ts` (`createSaleAtomic`, `voidSaleAtomic`, `returnSaleItemsAtomic`) dan `inventory.repository.ts` (`adjustStockAtomic`, `transferStockAtomic`) untuk mencegah *race condition* multi-kasir & tabrakan nomor struk.
* **Penanganan Selisih Harga Offline (`PRICE_DRIFT`)** (`src/features/sync/price-drift.ts`, `/api/sync/push`, `OfflineOutboxModal.tsx`): mendeteksi perubahan harga saat kasir offline, mencatat `OFFLINE_SALE_PRICE_DRIFT` di Audit Log, dan menyediakan resolusi penyesuaian diskon selisih 1-klik agar laci fisik tetap cocok.
* **HTTP Security Headers** (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` produksi, `poweredByHeader: false`) di `next.config.ts`.
* **Ubah Kata Sandi Mandiri** (`/api/auth/change-password`, rate-limited, + `ChangePasswordModal.tsx` di header) untuk seluruh peran pengguna aktif.

### ✅ Fase 12 (Paket 3) — Operasional Grosir Lanjutan & Kesiapan Demo Klien
* **Update HPP Otomatis (*Moving Average*)** (`src/features/inventory/costing.ts`) saat mencatat `PURCHASE_IN` dengan harga modal baru + pratinjau HPP baru secara *real-time* di modal mutasi stok `/products`.
* **Transfer Stok Antar Cabang Atomik** (`POST /api/inventory/transfer`, khusus `OWNER`/`ADMIN`) dengan *Optimistic Locking* di cabang asal & tujuan, pencatatan 2 baris ledger (`TRANSFER_OUT` & `TRANSFER_IN`), `SyncChange` kedua cabang, Audit Log `STOCK_TRANSFERRED`, dan modal UI transfer di `/products`.
* **Script Demo Seeder Terisolasi (`npm run db:seed:demo` / `scripts/seed-demo.ts`)**: menyiapkan tenant demo terpisah (`agen-berkah-demo`) lengkap dengan 2 cabang, 3 akun peran, 8 produk sembako multi-satuan & tier grosir, 5 pelanggan warung, shift kasir, transfer stok, dan histori 7 hari penjualan tanpa menyentuh data toko asli.

### ✅ Fase O2O-A — Etalase Belanja Online (`/shop/[tenantSlug]`), Lacak Pesanan & Dashboard Pesanan (`/orders`)
* **Skema & Migrasi O2O (`20261201133000_add_o2o_storefront_and_orders`)**: penambahan `Product.imageUrl`, `Product.isOnlineVisible`, pengaturan O2O per cabang pada `Store` (`isOnlineEnabled`, `onlineDeliveryEnabled`, `onlinePickupEnabled`, `deliveryFee`, `minOrderAmount`, `freeDeliveryMinAmount`, `onlineWhatsapp`, `onlinePaymentNotes`), `Sale.channel` (`POS` / `ONLINE`) + `Sale.onlineOrderId`, serta tabel `OnlineOrder` dan `OnlineOrderItem`.
* **Upload Foto Produk & Pengaturan Cabang**: endpoint upload `POST /api/uploads/product-image` (validasi magic bytes JPG/PNG/WEBP maks. 2 MB) + penayangan `GET /api/uploads/products/[tenantId]/[filename]`, dukungan tempel URL gambar, toggle visibilitas online di `/products`, dan saklar etalase online + salin link di `/settings`.
* **Etalase Belanja Publik & Lacak Pesanan**: halaman *mobile-first* `/shop/[tenantSlug]` (pilihan cabang, multi-satuan, harga grosir bertingkat otomatis, stok tersedia `qtyOnHand - reservedQty`, checkout Delivery/Pickup, COD/QRIS/Transfer, integrasi WhatsApp) dan `/track/[orderNumber]` (pelacakan progres status dengan perlindungan privasi berbasis token).
* **Dashboard Pesanan Online (`/orders`) & Badge Notifikasi**: kelola alur `NEW -> CONFIRMED` (tahan stok atomik di `StockBalance.reservedQty`) `-> PREPARING -> OUT_FOR_DELIVERY / READY_FOR_PICKUP -> COMPLETED` (konversi atomik ke `Sale`, potong stok asli, kaitkan/buat `Customer`, masuk Shift Kasir aktif atau terminal virtual `ONLINE-WEB`, cetak slip 80mm, serta badge pesanan baru di `WorkspaceShell`).

### ✅ Fase O2O-B Inti — Aplikasi Sisi Pelanggan (`/shop`, Akun Konsumen, Buku Alamat & 1-Click Reorder)
* **Direktori Toko Publik (`/shop`) & Pintu Masuk Beranda**: halaman jelajah seluruh toko/agen grosir yang mengaktifkan etalase online (`GET /api/public/shops`), pencarian nama/kota, chip filter kota, informasi ongkir & ambang gratis ongkir, serta tombol **Belanja Online** di halaman depan.
* **Akun Pembeli Terisolasi (`ConsumerAccount` & `ConsumerAddress`)**: registrasi & login berbasis No. WhatsApp (`grosir_consumer_session`, terpisah dari sesi staf kasir), normalisasi nomor `628...`, Buku Alamat pengiriman (*Rumah / Warung / Kantor*), serta *autofill* 1 ketukan saat checkout di `/shop/[tenantSlug]` (migrasi: `20261201150000_add_consumer_accounts_and_addresses`).
* **Pesanan Saya (`/shop/orders`) & *1-Click Reorder***: tab status (*Sedang Berjalan*, *Selesai*, *Dibatalkan*, *Semua*), terhubung ke pesanan sebelumnya berdasarkan akun dan nomor WA, serta tombol **Pesan Lagi** yang mengisi ulang keranjang cabang terkait secara otomatis.
* **Customer Mobile App Shell (`CustomerAppShell`)**: navigasi bawah khusus HP 4 tab (*Belanja*, *Pesanan*, *Lacak*, *Akun*) dengan badge pesanan aktif dan kontrol jeda animasi latar.

---

## 4. Struktur Direktori Proyek

```text
grosir-pos/
├── prisma/
│   ├── schema.prisma                                      # 19 model aktif (tanpa kasbon)
│   ├── seed.ts                                            # Seed dummy nonaktif (daftar via /register)
│   └── migrations/
│       ├── 20261124033502_init_foundation/migration.sql
│       ├── 20261126095000_remove_kasbon_module/migration.sql
│       └── 20261130052500_add_cashier_shifts_and_sale_returns/migration.sql
├── public/                                                # PWA manifest, Service Worker & ikon
├── scripts/
│   └── verify-db.ts                                       # Skrip verifikasi relasi & data DB
├── tests/                                                 # Automated unit tests (Vitest)
└── src/
    ├── middleware.ts                                      # Proteksi JWT rute dashboard & auth
    ├── app/
    │   ├── globals.css                                    # Tailwind v4 + @media print struk 80mm
    │   ├── layout.tsx & page.tsx                          # Root layout (PWA) & redirect awal
    │   ├── (auth)/
    │   │   ├── login/page.tsx
    │   │   └── register/page.tsx
    │   ├── (dashboard)/
    │   │   ├── dashboard/page.tsx                         # Ringkasan operasional, setup guide & omzet
    │   │   ├── pos/page.tsx                               # Layar kasir POS, offline outbox, parkir, shift
    │   │   ├── shifts/page.tsx                            # Riwayat shift kasir & rekonsiliasi laci
    │   │   ├── products/page.tsx                          # Katalog multi-satuan, tier grosir, stok
    │   │   ├── customers/page.tsx                         # Direktori pelanggan & riwayat belanja
    │   │   ├── reports/page.tsx                           # Laporan laba, grafik & ekspor .xlsx
    │   │   ├── audit-logs/page.tsx                        # Penelusuran jejak audit sistem
    │   │   ├── devices/page.tsx                           # Registrasi & binding perangkat kasir
    │   │   └── settings/page.tsx                          # Profil toko, multi-cabang & staf RBAC
    │   └── api/
    │       ├── health/route.ts
    │       ├── auth/{login,logout,me,register,switch-context}/route.ts
    │       ├── devices/{route.ts,bind/route.ts,register/route.ts}
    │       ├── products/{route.ts,[productId]/route.ts}
    │       ├── inventory/{adjust/route.ts,movements/route.ts}
    │       ├── sales/{route.ts,[saleId]/route.ts,[saleId]/void/route.ts,[saleId]/return/route.ts}
    │       ├── shifts/{route.ts,[shiftId]/route.ts,[shiftId]/cash-movements/route.ts,[shiftId]/close/route.ts}
    │       ├── customers/{route.ts,[customerId]/route.ts}
    │       ├── settings/tenant/route.ts
    │       ├── stores/{route.ts,[storeId]/route.ts}
    │       ├── staff/{route.ts,[memberId]/route.ts}
    │       ├── reports/sales/{route.ts,export/route.ts}
    │       ├── audit-logs/route.ts
    │       └── sync/{pull,push}/route.ts
    ├── components/
    │   ├── layout/WorkspaceHeader.tsx                     # Navigasi 2-tier, store switcher, status terminal
    │   ├── pwa/PwaRegistrar.tsx
    │   └── pos/{ReceiptModal,SalesHistoryModal,OfflineOutboxModal,HeldCartsModal,ShiftDrawerModal}.tsx
    ├── features/                                          # Domain schemas & kalkulasi murni (client+server)
    │   ├── audit/schemas.ts
    │   ├── customers/schemas.ts
    │   ├── inventory/{pricing.ts,schemas.ts}
    │   ├── pos/{calculations.ts,held-carts.ts,returns.ts,schemas.ts}
    │   ├── reports/schemas.ts
    │   ├── settings/schemas.ts
    │   ├── shifts/{calculations.ts,schemas.ts}
    │   └── sync/{offline-db.ts,schemas.ts,sync-client.ts}
    ├── infrastructure/database/prisma.ts
    ├── lib/{date.ts,errors.ts,timezone.ts}
    ├── server/
    │   ├── auth/{cookies.ts,guard.ts,jwt.ts,rate-limit.ts}
    │   ├── reports/excel-builder.ts                       # Generator workbook ExcelJS (.xlsx)
    │   ├── repositories/{audit,auth,customer,device,inventory,product,report,sale,settings,shift,sync}.repository.ts
    │   └── services/{audit,auth,customer,device,inventory,product,report,sale,settings,shift,sync}.service.ts
    └── types/{audit,auth,customer,domain,enums,inventory,pos,report,settings,shift,sync}.ts
```

---

## 5. Ringkasan Skema Database (19 Model Aktif)

| Domain | Model Prisma | Keterangan |
| :--- | :--- | :--- |
| **Tenant & Akses** | `Tenant`, `Store`, `AppUser`, `TenantMember`, `Device` | Multi-tenant, multi-outlet, RBAC 4 peran, terminal kasir. |
| **Katalog & Harga** | `Product`, `ProductUnit`, `ProductPriceTier` | Multi-satuan (`factorToBase`), barcode per satuan, harga grosir bertingkat. |
| **Inventaris** | `StockBalance`, `StockMovement` | Saldo per outlet (`hasShortage`, `reservedQty`), *append-only stock ledger*. |
| **Penjualan & Retur** | `Sale`, `SaleItem`, `SalePayment`, `SaleReturn`, `SaleReturnItem` | Transaksi + snapshot harga/HPP + pembayaran (`CASH`/`TRANSFER`/`QRIS`) + retur sebagian (`PARTIAL_RETURN`). |
| **Shift Kasir** | `CashierShift`, `ShiftCashMovement` | Buka/tutup shift, modal awal, kas masuk/keluar operasional, dan rekonsiliasi selisih laci. |
| **Pelanggan** | `Customer` | Direktori pelanggan/member & relasi riwayat `Sale` (tanpa kasbon). |
| **SaaS Wallet** | `TenantWallet`, `WalletTransaction` | Fondasi kredit pay-as-you-go (disiapkan untuk add-on WA/notifikasi O2O ke depan). |
| **Sync & Audit** | `SyncReceipt`, `SyncChange`, `AuditLog` | Idempotensi transaksi, cursor-based sync feed, dan jejak audit. |

---

## 6. Matriks Hak Akses (RBAC)

| Modul / Endpoint | `OWNER` | `ADMIN` | `CASHIER` | `STOCK_KEEPER` |
| :--- | :---: | :---: | :---: | :---: |
| **Dashboard (`/dashboard`)** | ✅ | ✅ | ✅ | ✅ |
| **Pindah Cabang (*Store Switcher*)** | ✅ | ✅ | ❌ *(Terkunci 1 cabang)* | ❌ *(Terkunci 1 cabang)* |
| **Kasir POS (`/pos`, `POST /api/sales`)** | ✅ *(Wajib device)* | ✅ *(Wajib device)* | ✅ *(Wajib device)* | ❌ *(Read-only)* |
| **Shift Kasir (`/shifts`, `/api/shifts/*`)** | ✅ | ✅ | ✅ | ❌ *(Baca saja)* |
| **Void & Retur Barang (`void`, `return`)** | ✅ | ✅ | ❌ | ❌ |
| **Produk & Stok (`POST/PATCH` produk, mutasi stok)** | ✅ | ✅ | ❌ *(Baca katalog saja)* | ✅ |
| **Pelanggan (`/customers`, `POST/PATCH`)** | ✅ | ✅ | ✅ | ❌ *(Baca saja)* |
| **Perangkat — Ikat (`POST /api/devices/bind`)** | ✅ | ✅ | ✅ | ✅ |
| **Perangkat — Daftar Baru (`POST /api/devices/register`)** | ✅ | ✅ | ❌ | ❌ |
| **Laporan & Ekspor Excel (`/reports`, `/api/reports/*`)** | ✅ | ✅ | ❌ | ❌ |
| **Audit Log (`/audit-logs`, `/api/audit-logs`)** | ✅ | ✅ | ❌ | ❌ |
| **Pengaturan Cabang & Staf (`/settings`, `/api/stores`, `/api/staff`)** | ✅ | ✅ *(Tidak bisa ubah OWNER)* | ❌ | ❌ |
| **Ubah Profil & Kebijakan Stok Tenant (`PATCH /api/settings/tenant`)** | ✅ | ❌ *(Baca saja)* | ❌ | ❌ |

---

## 7. Panduan Menjalankan & Verifikasi Lokal

### Prasyarat
* Node.js 20+
* MySQL / MariaDB (misal XAMPP pada `127.0.0.1:3306`) dengan database `grosir_pos`.

### Konfigurasi `.env`
Salin `.env.example` menjadi `.env` dan pastikan variabel berikut terisi:
```env
NODE_ENV="development"
APP_TIMEZONE="Asia/Jakarta"
AUTH_SECRET="ganti-dengan-secret-minimal-32-karakter-acak"
DATABASE_URL="mysql://root:@127.0.0.1:3306/grosir_pos"
```

### Perintah Penting
```bash
# Install dependensi
npm install

# Validasi skema & generate Prisma Client
npm run db:validate
npm run db:generate

# Terapkan seluruh migrasi ke MySQL lokal
npx prisma migrate deploy

# Jalankan server development (http://localhost:3000)
npm run dev

# (Opsional) Siapkan tenant demo terisolasi khusus presentasi klien
# Login Owner Demo: demo.owner@grosirpos.id | Password: Demo1234!
npm run db:seed:demo

# Verifikasi kualitas kode, unit test & build produksi
npm test
npx tsc --noEmit
npm run lint
npm run build
```

---

## 8. Rencana Pengembangan Selanjutnya (Roadmap)

Inti **GrosirPOS (Paket 1–3)** sudah matang untuk pemakaian langsung di toko sekaligus demo klien. Berikut tahapan strategis berikutnya:

### A. Persiapan Deployment Produksi (Cloud)
1. **Migrasi PostgreSQL & Hosting Produksi**
   * Migrasi provider Prisma dari MySQL lokal ke PostgreSQL produksi (Supabase / Neon) sesuai template `.env.example` dan konfigurasi deployment (Vercel / VPS + HTTPS).
   * Integrasi Redis rate limiter (opsional untuk deployment multi-instance serverless).

### B. Visi Jangka Menengah & Panjang — Ekspansi Ekosistem O2O Hyperlocal ("Alfagift untuk Agen & Warung Grosir")

> **Konsep Inti**: Konsumen rumah tangga maupun pemilik warung kecil dapat memesan kebutuhan pokok secara online dari rumah langsung ke agen/warung grosir terdekat tanpa harus datang ke toko, dengan **1 sumber kebenaran stok & harga** yang terhubung real-time ke kasir GrosirPOS.

4. **Fase O2O-A — Etalase Belanja per Toko (`/shop/[tenantSlug]`) & Pesanan Masuk ke POS (`/orders`)**
   * **Etalase PWA Mobile-First** per agen/cabang memanfaatkan `Tenant.slug` yang sudah ada: cari barang, lihat foto produk, pilih satuan (`Pcs`/`Renceng`/`Dus`/`Kg`), dan otomatis mendapat harga grosir bertingkat sesuai qty.
   * **Dukungan Foto Produk & Profil Toko Online** (jam operasional, radius/tarif ongkir kurir toko, minimal belanja, nomor WA toko).
   * **Checkout Ringkas Konsumen**: pilih **Antar Kurir Toko (Delivery)** atau **Ambil di Toko (Pickup / Click & Collect)**, metode bayar **COD / Bayar di Tempat**, **Transfer Bank**, atau **QRIS Toko**, serta halaman **Lacak Pesanan (`/track/[orderCode]`)**.
   * **Integrasi Penuh ke Layar POS (`/orders` + notifikasi di `/pos`)**: alur `NEW` → `CONFIRMED` (otomatis menahan stok via `StockBalance.reservedQty`) → `PREPARING` → `OUT_FOR_DELIVERY` / `READY_FOR_PICKUP` → `COMPLETED` (otomatis berubah menjadi `Sale`, memotong stok asli, masuk Shift Kasir & Laporan Excel).
5. **Fase O2O-B — Akun Konsumen, Pembayaran Otomatis & Retensi**
   * Login konsumen via No. HP / WhatsApp, manajemen alamat pengiriman tersimpan, riwayat belanja, dan tombol **Pesan Lagi (*1-Click Reorder*)** untuk belanja bulanan/kulakan rutin.
   * Integrasi **Payment Gateway** (Midtrans / Xendit) untuk verifikasi otomatis QRIS dinamis & Virtual Account.
   * **Notifikasi WhatsApp Otomatis** status pesanan menggunakan saldo kredit **`TenantWallet` / `WalletTransaction`** yang skemanya sudah disiapkan.
   * Promo, voucher diskon, dan poin loyalitas pelanggan per toko.
6. **Fase O2O-C — Direktori Agen Terdekat (Skala Nasional), Mode Kurir & Aplikasi Mobile**
   * **Beranda Pencarian Agen/Warung Terdekat** berbasis lokasi GPS (penambahan `latitude`, `longitude`, dan radius layanan pada model `Store`) agar konsumen dapat menemukan agen/warung grosir terdekat di sekitarnya.
   * **Mode Kurir Toko**: tampilan khusus HP bagi kurir internal agen (daftar antar harian, navigasi Google Maps, bukti serah terima, dan rekap setoran COD ke shift kasir).
   * **Publikasi Aplikasi Mobile (Android/iOS)** ke Play Store/App Store melalui Capacitor/TWA dari fondasi PWA yang telah matang.

---

## 9. Catatan Handoff untuk Gemini AI Berikutnya

Jika Anda adalah sesi **Gemini AI** yang menerima `README.md` ini untuk melanjutkan proyek:
1. Hormati seluruh poin di **Bagian 1 (Keputusan Bisnis & Aturan Inti)** — jangan mengembalikan modul kasbon, pertahankan ekspor laporan dalam format Excel murni (`.xlsx`) via `exceljs`, dan pertahankan `TenantWallet` untuk kebutuhan fitur SaaS/O2O ke depan.
2. Ikuti pola arsitektur berlapis yang sudah mapan: `src/types/*` → `src/features/*/schemas.ts` → `src/server/repositories/*.repository.ts` → `src/server/services/*.service.ts` → `src/app/api/**/route.ts` → `src/app/(dashboard)/*/page.tsx`.
3. Selalu gunakan `requireAuthContext` pada setiap API route (kecuali endpoint etalase publik O2O di masa depan yang wajib tetap terisolasi per `tenantId`/`storeId`), `handleApiError` untuk respons error standar, dan `prisma.$transaction` untuk operasi multi-tabel.
4. Setelah setiap perubahan kode, wajib verifikasi dengan `npm test`, `npx tsc --noEmit`, `npm run lint`, dan `npm run build` sebelum melaporkan selesai.
5. Catatan Git: lakukan `git commit` & `git push` berkala setiap menyelesaikan satu paket fitur agar checkpoint repository selalu aman.
