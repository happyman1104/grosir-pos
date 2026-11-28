# GrosirPOS — SaaS Point of Sale Retail & Grosir Multi-Outlet

**GrosirPOS** adalah aplikasi **SaaS Point of Sale (POS) multi-tenant** berbasis web yang dirancang khusus untuk operasional toko kelontong, agen sembako, dan grosir multi-cabang di Indonesia.

Dokumen `README.md` ini disusun sebagai **dokumen acuan utama (*single source of truth*)** bagi developer maupun **Gemini AI** pada sesi pengembangan berikutnya agar konteks arsitektur, keputusan bisnis, progres tiap fase, dan konvensi kode tetap terjaga konsisten.

---

## 1. Keputusan Bisnis & Aturan Inti (Wajib Diikuti AI)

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

---

## 4. Struktur Direktori Proyek

```text
grosir-pos/
├── prisma/
│   ├── schema.prisma                                      # 15 model aktif (tanpa kasbon)
│   ├── seed.ts                                            # Seed dummy nonaktif (daftar via /register)
│   └── migrations/
│       ├── 20261124033502_init_foundation/migration.sql
│       └── 20261126095000_remove_kasbon_module/migration.sql
├── scripts/
│   └── verify-db.ts                                       # Skrip verifikasi relasi & data DB
└── src/
    ├── middleware.ts                                      # Proteksi JWT rute dashboard & auth
    ├── app/
    │   ├── globals.css                                    # Tailwind v4 + @media print struk 80mm
    │   ├── layout.tsx & page.tsx                          # Root layout & redirect awal
    │   ├── (auth)/
    │   │   ├── login/page.tsx
    │   │   └── register/page.tsx
    │   ├── (dashboard)/
    │   │   ├── dashboard/page.tsx                         # Ringkasan operasional & omzet hari ini
    │   │   ├── pos/page.tsx                               # Layar kasir POS + scanner + split payment
    │   │   ├── products/page.tsx                          # Katalog multi-satuan, tier grosir, stok
    │   │   ├── customers/page.tsx                         # Direktori pelanggan & riwayat belanja
    │   │   ├── reports/page.tsx                           # Laporan laba, grafik & ekspor .xlsx
    │   │   ├── devices/page.tsx                           # Registrasi & binding perangkat kasir
    │   │   └── settings/page.tsx                          # Profil toko, multi-cabang & staf RBAC
    │   └── api/
    │       ├── health/route.ts
    │       ├── auth/{login,logout,me,register,switch-context}/route.ts
    │       ├── devices/{route.ts,bind/route.ts,register/route.ts}
    │       ├── products/{route.ts,[productId]/route.ts}
    │       ├── inventory/{adjust/route.ts,movements/route.ts}
    │       ├── sales/{route.ts,[saleId]/route.ts,[saleId]/void/route.ts}
    │       ├── customers/{route.ts,[customerId]/route.ts}
    │       ├── settings/tenant/route.ts
    │       ├── stores/{route.ts,[storeId]/route.ts}
    │       ├── staff/{route.ts,[memberId]/route.ts}
    │       └── reports/sales/{route.ts,export/route.ts}
    ├── components/
    │   ├── layout/WorkspaceHeader.tsx                     # Navigasi utama, store switcher, status terminal
    │   └── pos/{ReceiptModal.tsx,SalesHistoryModal.tsx}
    ├── features/                                          # Domain schemas & kalkulasi murni (client+server)
    │   ├── customers/schemas.ts
    │   ├── inventory/{pricing.ts,schemas.ts}
    │   ├── pos/{calculations.ts,schemas.ts}
    │   ├── reports/schemas.ts
    │   └── settings/schemas.ts
    ├── infrastructure/database/prisma.ts
    ├── lib/{date.ts,errors.ts,timezone.ts}
    ├── server/
    │   ├── auth/{cookies.ts,guard.ts,jwt.ts}
    │   ├── reports/excel-builder.ts                       # Generator workbook ExcelJS (.xlsx)
    │   ├── repositories/{auth,customer,device,inventory,product,report,sale,settings}.repository.ts
    │   └── services/{auth,customer,device,inventory,product,report,sale,settings}.service.ts
    └── types/{auth,customer,domain,enums,inventory,pos,report,settings}.ts
```

---

## 5. Ringkasan Skema Database (15 Model Aktif)

| Domain | Model Prisma | Keterangan |
| :--- | :--- | :--- |
| **Tenant & Akses** | `Tenant`, `Store`, `AppUser`, `TenantMember`, `Device` | Multi-tenant, multi-outlet, RBAC 4 peran, terminal kasir. |
| **Katalog & Harga** | `Product`, `ProductUnit`, `ProductPriceTier` | Multi-satuan (`factorToBase`), barcode per satuan, harga grosir bertingkat. |
| **Inventaris** | `StockBalance`, `StockMovement` | Saldo per outlet (`hasShortage`), *append-only stock ledger*. |
| **Penjualan** | `Sale`, `SaleItem`, `SalePayment` | Transaksi + snapshot harga/HPP + pembayaran (`CASH`/`TRANSFER`/`QRIS`). |
| **Pelanggan** | `Customer` | Direktori pelanggan/member & relasi riwayat `Sale` (tanpa kasbon). |
| **SaaS Wallet** | `TenantWallet`, `WalletTransaction` | Fondasi kredit pay-as-you-go (belum dibuat UI/API-nya). |
| **Sync & Audit** | `SyncReceipt`, `SyncChange`, `AuditLog` | Idempotensi transaksi, cursor-based sync feed, dan jejak audit. |

---

## 6. Matriks Hak Akses (RBAC)

| Modul / Endpoint | `OWNER` | `ADMIN` | `CASHIER` | `STOCK_KEEPER` |
| :--- | :---: | :---: | :---: | :---: |
| **Dashboard (`/dashboard`)** | ✅ | ✅ | ✅ | ✅ |
| **Pindah Cabang (*Store Switcher*)** | ✅ | ✅ | ❌ *(Terkunci 1 cabang)* | ❌ *(Terkunci 1 cabang)* |
| **Kasir POS (`/pos`, `POST /api/sales`)** | ✅ *(Wajib device)* | ✅ *(Wajib device)* | ✅ *(Wajib device)* | ❌ *(Read-only)* |
| **Void Transaksi (`POST /api/sales/[id]/void`)** | ✅ | ✅ | ❌ | ❌ |
| **Produk & Stok (`POST/PATCH` produk, mutasi stok)** | ✅ | ✅ | ❌ *(Baca katalog saja)* | ✅ |
| **Pelanggan (`/customers`, `POST/PATCH`)** | ✅ | ✅ | ✅ | ❌ *(Baca saja)* |
| **Perangkat — Ikat (`POST /api/devices/bind`)** | ✅ | ✅ | ✅ | ✅ |
| **Perangkat — Daftar Baru (`POST /api/devices/register`)** | ✅ | ✅ | ❌ | ❌ |
| **Laporan & Ekspor Excel (`/reports`, `/api/reports/*`)** | ✅ | ✅ | ❌ | ❌ |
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

# Verifikasi kualitas kode & build produksi
npx tsc --noEmit
npm run lint
npm run build
```

---

## 8. Rencana Pengembangan Selanjutnya (Fase 8+)

Berikut modul yang belum dibangun dan siap dilanjutkan pada fase berikutnya:

1. **Fase 8 — Offline-First Sync Engine & PWA**
   * Endpoint `/api/sync/pull` (membaca `SyncChange` berbasis `cursorSeq`) & `/api/sync/push` (memproses antrean transaksi offline dengan idempotensi `SyncReceipt`).
   * Penyimpanan lokal IndexedDB di browser untuk katalog produk, pelanggan, dan *outbox* transaksi saat internet terputus, plus Service Worker / PWA manifest.
2. **Fase 9 — Audit Log Viewer & Pengamanan Operasional**
   * Halaman `/audit-logs` khusus `OWNER`/`ADMIN` untuk menelusuri seluruh aktivitas (`SALE_CREATED`, `SALE_VOIDED`, `STOCK_ADJUSTED`, `REPORT_EXPORTED_EXCEL`, perubahan staf/cabang).
   * Automated unit & integration tests (Vitest) untuk `pricing.ts`, `calculations.ts`, `excel-builder.ts`, dan transaksi atomik.
3. **Fase 10 — SaaS Wallet & Persiapan Deployment Produksi**
   * Modul `TenantWallet` / `WalletTransaction` (jika dibutuhkan untuk fitur add-on seperti struk WhatsApp / OCR).
   * Migrasi provider Prisma dari MySQL dev ke PostgreSQL (Supabase) sesuai template `.env.example` dan deployment produksi.

---

## 9. Catatan Handoff untuk Gemini AI Berikutnya

Jika Anda adalah sesi **Gemini AI** yang menerima `README.md` ini untuk melanjutkan proyek:
1. Hormati seluruh poin di **Bagian 1 (Keputusan Bisnis & Aturan Inti)** — jangan mengembalikan modul kasbon, dan pertahankan ekspor laporan dalam format Excel murni (`.xlsx`) via `exceljs`.
2. Ikuti pola arsitektur berlapis yang sudah mapan: `src/types/*` → `src/features/*/schemas.ts` → `src/server/repositories/*.repository.ts` → `src/server/services/*.service.ts` → `src/app/api/**/route.ts` → `src/app/(dashboard)/*/page.tsx`.
3. Selalu gunakan `requireAuthContext` pada setiap API route, `handleApiError` untuk respons error standar, dan `prisma.$transaction` untuk operasi multi-tabel.
4. Setelah setiap perubahan, wajib verifikasi dengan `npx tsc --noEmit`, `npm run lint`, dan `npm run build` sebelum melaporkan selesai.
5. Catatan Git: pastikan melakukan `git commit` berkala karena perubahan sejak commit awal proyek masih perlu di-checkpoint di repository lokal.
