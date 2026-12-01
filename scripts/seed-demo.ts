import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import Decimal from "decimal.js";
import { getJakartaDateSegment } from "../src/lib/date";

const prisma = new PrismaClient();

const DEMO_TENANT_SLUG = "agen-berkah-demo";
const DEMO_PASSWORD_PLAIN = "Demo1234!";
const DEMO_USERS = [
  {
    email: "demo.owner@grosirpos.id",
    fullName: "H. Ahmad Fauzi (Owner)",
    phone: "081234560001",
    role: "OWNER" as const,
  },
  {
    email: "demo.kasir@grosirpos.id",
    fullName: "Siti Rahmawati (Kasir)",
    phone: "081234560002",
    role: "CASHIER" as const,
  },
  {
    email: "demo.gudang@grosirpos.id",
    fullName: "Dedi Kurniawan (Gudang)",
    phone: "081234560003",
    role: "STOCK_KEEPER" as const,
  },
];

function daysAgoUtc(days: number, hourWib = 10, minute = 0): Date {
  const now = new Date();
  const target = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  // Set jam WIB (UTC+7) -> konversi ke UTC
  const utcHour = hourWib - 7;
  target.setUTCHours(utcHour, minute, 0, 0);
  return target;
}

async function cleanupExistingDemoTenant() {
  const existing = await prisma.tenant.findUnique({
    where: { slug: DEMO_TENANT_SLUG },
    select: { id: true },
  });

  if (existing) {
    const tid = existing.id;
    await prisma.$transaction(async (tx) => {
      await tx.saleReturnItem.deleteMany({ where: { tenantId: tid } });
      await tx.saleReturn.deleteMany({ where: { tenantId: tid } });
      await tx.salePayment.deleteMany({ where: { tenantId: tid } });
      await tx.saleItem.deleteMany({ where: { tenantId: tid } });
      await tx.sale.deleteMany({ where: { tenantId: tid } });
      await tx.shiftCashMovement.deleteMany({ where: { tenantId: tid } });
      await tx.cashierShift.deleteMany({ where: { tenantId: tid } });
      await tx.stockMovement.deleteMany({ where: { tenantId: tid } });
      await tx.stockBalance.deleteMany({ where: { tenantId: tid } });
      await tx.productPriceTier.deleteMany({ where: { tenantId: tid } });
      await tx.productUnit.deleteMany({ where: { tenantId: tid } });
      await tx.product.deleteMany({ where: { tenantId: tid } });
      await tx.customer.deleteMany({ where: { tenantId: tid } });
      await tx.syncReceipt.deleteMany({ where: { tenantId: tid } });
      await tx.syncChange.deleteMany({ where: { tenantId: tid } });
      await tx.auditLog.deleteMany({ where: { tenantId: tid } });
      await tx.walletTransaction.deleteMany({ where: { tenantId: tid } });
      await tx.tenantWallet.deleteMany({ where: { tenantId: tid } });
      await tx.device.deleteMany({ where: { tenantId: tid } });
      await tx.tenantMember.deleteMany({ where: { tenantId: tid } });
      await tx.store.deleteMany({ where: { tenantId: tid } });
      await tx.tenant.delete({ where: { id: tid } });
    });
  }

  // Bersihkan akun demo khusus bila tidak terikat tenant lain
  for (const u of DEMO_USERS) {
    const found = await prisma.appUser.findUnique({
      where: { email: u.email },
      include: { memberships: true },
    });
    if (found && found.memberships.length === 0) {
      await prisma.appUser.delete({ where: { id: found.id } });
    }
  }
}

async function main() {
  console.log("Menyiapkan lingkungan Demo GrosirPOS (terisolasi)...");
  await cleanupExistingDemoTenant();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD_PLAIN, 10);

  // 1. Buat Tenant, Wallet & 2 Cabang
  const tenant = await prisma.tenant.create({
    data: {
      name: "Agen Sembako Berkah Jaya (Demo)",
      slug: DEMO_TENANT_SLUG,
      businessType: "HYBRID",
      tagline: "Agen Sembako & Grosir Kebutuhan Harian",
      ownerName: "H. Ahmad Fauzi",
      taxId: "01.234.567.8-407.000",
      email: "admin@agenberkahjaya.id",
      phone: "081234560000",
      city: "Kota Bekasi, Jawa Barat",
      address: "Jl. Raya Pasar Induk No. 88, Bekasi",
      operatingHours: "Setiap hari, 07.00 - 21.00 WIB",
      receiptFooter:
        "Terima kasih sudah berbelanja di Agen Berkah Jaya. Komplain barang maks 1x24 jam dengan membawa struk.",
      showStoreContactOnReceipt: true,
      stockPolicy: "ALLOW_NEGATIVE_WITH_FLAG",
      isActive: true,
    },
  });

  await prisma.tenantWallet.create({
    data: {
      tenantId: tenant.id,
      balance: "0.00",
      currency: "IDR",
      isActive: true,
    },
  });

  const storePusat = await prisma.store.create({
    data: {
      tenantId: tenant.id,
      code: "PST",
      name: "Gudang & Toko Pusat",
      phone: "021-8899001",
      address: "Jl. Raya Pasar Induk No. 88",
      isMain: true,
      isActive: true,
    },
  });

  const storeCabang = await prisma.store.create({
    data: {
      tenantId: tenant.id,
      code: "CBG2",
      name: "Cabang Pasar Baru",
      phone: "021-8899002",
      address: "Ruko Pasar Baru Blok C-12",
      isMain: false,
      isActive: true,
    },
  });

  // 2. Buat 3 User Staf Demo
  const userRecords: Record<string, { id: string; fullName: string }> = {};
  for (const u of DEMO_USERS) {
    const user = await prisma.appUser.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, phone: u.phone, passwordHash, isActive: true },
      create: {
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        passwordHash,
        isActive: true,
      },
    });
    await prisma.tenantMember.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        defaultStoreId: storePusat.id,
        role: u.role,
        isActive: true,
      },
    });
    userRecords[u.role] = { id: user.id, fullName: user.fullName };
  }

  // 3. Buat 2 Perangkat Kasir
  const devPusat = await prisma.device.create({
    data: {
      tenantId: tenant.id,
      storeId: storePusat.id,
      deviceCode: "KASIR-01",
      deviceName: "Kasir Utama Pusat",
      lastSeenAt: new Date(),
      isActive: true,
    },
  });

  const devCabang = await prisma.device.create({
    data: {
      tenantId: tenant.id,
      storeId: storeCabang.id,
      deviceCode: "KASIR-02",
      deviceName: "Kasir Cabang Pasar Baru",
      lastSeenAt: new Date(),
      isActive: true,
    },
  });

  // 4. Buat 5 Pelanggan Warung / Reseller
  const customerSeed = [
    {
      code: "CUST-0001",
      name: "Warung Ibu Sari",
      phoneWhatsapp: "081211112201",
      address: "Perum Harapan Indah Blok B4",
    },
    {
      code: "CUST-0002",
      name: "Toko Kelontong Pak Budi",
      phoneWhatsapp: "081211112202",
      address: "Jl. Kemerdekaan No. 15",
    },
    {
      code: "CUST-0003",
      name: "Kedai Kopi Mas Anton",
      phoneWhatsapp: "081211112203",
      address: "Jl. Pemuda Raya No. 40",
    },
    {
      code: "CUST-0004",
      name: "Warung Mba Dewi",
      phoneWhatsapp: "081211112204",
      address: "Gang Mawar RT 03/05",
    },
    {
      code: "CUST-0005",
      name: "Catering Berkah Mandiri",
      phoneWhatsapp: "081211112205",
      address: "Jl. Nusantara No. 9",
    },
  ];

  const customers = [];
  for (const c of customerSeed) {
    const created = await prisma.customer.create({
      data: {
        tenantId: tenant.id,
        ...c,
        isActive: true,
      },
    });
    customers.push(created);
  }

  // 5. Buat 8 Produk Sembako & Grosir Multi-Satuan + Tier Grosir
  const productSpecs = [
    {
      sku: "MIE-IDM-GRG",
      barcode: "8998866200011",
      name: "Indomie Mi Goreng Spesial 85g",
      category: "Mie Instan",
      baseUnit: "PCS",
      isWeighable: false,
      costPrice: "2750.00",
      baseSellPrice: "3500.00",
      minStockAlert: "80.000",
      stockPusat: "640.000",
      stockCabang: "240.000",
      units: [
        { unitName: "PCS", factorToBase: "1.000", sellPrice: "3500.00", isBaseUnit: true, isDefaultSaleUnit: true, barcode: "8998866200011" },
        { unitName: "Renceng", factorToBase: "10.000", sellPrice: "32000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "8998866200012" },
        { unitName: "Dus", factorToBase: "40.000", sellPrice: "118000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "8998866200013" },
      ],
      tiers: [
        { unitName: "Dus", minQty: "5.000", price: "115000.00", tierLabel: "Grosir 5+ Dus" },
        { unitName: "Dus", minQty: "10.000", price: "113000.00", tierLabel: "Partai 10+ Dus" },
      ],
    },
    {
      sku: "MYK-TRP-1L",
      barcode: "8993053131011",
      name: "Minyak Goreng Tropical 1 Liter",
      category: "Sembako",
      baseUnit: "PCS",
      isWeighable: false,
      costPrice: "16200.00",
      baseSellPrice: "18500.00",
      minStockAlert: "24.000",
      stockPusat: "180.000",
      stockCabang: "60.000",
      units: [
        { unitName: "PCS", factorToBase: "1.000", sellPrice: "18500.00", isBaseUnit: true, isDefaultSaleUnit: true, barcode: "8993053131011" },
        { unitName: "Dus", factorToBase: "12.000", sellPrice: "212000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "8993053131012" },
      ],
      tiers: [
        { unitName: "Dus", minQty: "3.000", price: "206000.00", tierLabel: "Grosir 3+ Dus" },
      ],
    },
    {
      sku: "BRS-RMS-KG",
      barcode: "2000001000011",
      name: "Beras Ramos Premium Curah",
      category: "Sembako",
      baseUnit: "KG",
      isWeighable: true,
      costPrice: "13200.00",
      baseSellPrice: "15000.00",
      minStockAlert: "50.000",
      stockPusat: "325.000",
      stockCabang: "100.000",
      units: [
        { unitName: "KG", factorToBase: "1.000", sellPrice: "15000.00", isBaseUnit: true, isDefaultSaleUnit: true, barcode: null },
        { unitName: "Karung 25Kg", factorToBase: "25.000", sellPrice: "355000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "2000001000025" },
      ],
      tiers: [
        { unitName: "KG", minQty: "10.000", price: "14500.00", tierLabel: "Grosir 10+ Kg" },
      ],
    },
    {
      sku: "GUL-PSR-KG",
      barcode: "2000002000011",
      name: "Gula Pasir Putih Curah",
      category: "Sembako",
      baseUnit: "KG",
      isWeighable: true,
      costPrice: "15500.00",
      baseSellPrice: "18000.00",
      minStockAlert: "25.000",
      stockPusat: "145.500",
      stockCabang: "50.000",
      units: [
        { unitName: "KG", factorToBase: "1.000", sellPrice: "18000.00", isBaseUnit: true, isDefaultSaleUnit: true, barcode: null },
        { unitName: "Ons", factorToBase: "0.100", sellPrice: "2000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: null },
        { unitName: "Karung 50Kg", factorToBase: "50.000", sellPrice: "840000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "2000002000050" },
      ],
      tiers: [
        { unitName: "KG", minQty: "5.000", price: "17200.00", tierLabel: "Grosir 5+ Kg" },
      ],
    },
    {
      sku: "KPI-KPA-MIX",
      barcode: "8991002101011",
      name: "Kopi Kapal Api Special Mix 24g",
      category: "Minuman",
      baseUnit: "PCS",
      isWeighable: false,
      costPrice: "1400.00",
      baseSellPrice: "2000.00",
      minStockAlert: "50.000",
      stockPusat: "400.000",
      stockCabang: "150.000",
      units: [
        { unitName: "PCS", factorToBase: "1.000", sellPrice: "2000.00", isBaseUnit: true, isDefaultSaleUnit: false, barcode: "8991002101011" },
        { unitName: "Renceng", factorToBase: "10.000", sellPrice: "16500.00", isBaseUnit: false, isDefaultSaleUnit: true, barcode: "8991002101012" },
        { unitName: "Dus", factorToBase: "120.000", sellPrice: "186000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "8991002101013" },
      ],
      tiers: [
        { unitName: "Renceng", minQty: "5.000", price: "15800.00", tierLabel: "Grosir 5+ Renceng" },
      ],
    },
    {
      sku: "TEH-PCH-350",
      barcode: "8996001600011",
      name: "Teh Pucuk Harum 350ml",
      category: "Minuman",
      baseUnit: "PCS",
      isWeighable: false,
      costPrice: "2600.00",
      baseSellPrice: "3500.00",
      minStockAlert: "48.000",
      stockPusat: "288.000",
      stockCabang: "96.000",
      units: [
        { unitName: "PCS", factorToBase: "1.000", sellPrice: "3500.00", isBaseUnit: true, isDefaultSaleUnit: true, barcode: "8996001600011" },
        { unitName: "Dus", factorToBase: "24.000", sellPrice: "72000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "8996001600024" },
      ],
      tiers: [
        { unitName: "Dus", minQty: "3.000", price: "69000.00", tierLabel: "Grosir 3+ Dus" },
      ],
    },
    {
      sku: "TLR-AYM-KG",
      barcode: "2000003000011",
      name: "Telur Ayam Negeri Segar",
      category: "Sembako",
      baseUnit: "KG",
      isWeighable: true,
      costPrice: "25500.00",
      baseSellPrice: "29000.00",
      minStockAlert: "15.000",
      stockPusat: "62.500",
      stockCabang: "25.000",
      units: [
        { unitName: "KG", factorToBase: "1.000", sellPrice: "29000.00", isBaseUnit: true, isDefaultSaleUnit: true, barcode: null },
        { unitName: "Peti 15Kg", factorToBase: "15.000", sellPrice: "412000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: null },
      ],
      tiers: [],
    },
    {
      sku: "SBN-RNS-770",
      barcode: "8999999500011",
      name: "Rinso Anti Noda 770g",
      category: "Kebutuhan Rumah",
      baseUnit: "PCS",
      isWeighable: false,
      costPrice: "19500.00",
      baseSellPrice: "23500.00",
      minStockAlert: "20.000",
      stockPusat: "8.000", // Sengaja menipis untuk demo alert Stok Menipis!
      stockCabang: "24.000",
      units: [
        { unitName: "PCS", factorToBase: "1.000", sellPrice: "23500.00", isBaseUnit: true, isDefaultSaleUnit: true, barcode: "8999999500011" },
        { unitName: "Dus", factorToBase: "12.000", sellPrice: "264000.00", isBaseUnit: false, isDefaultSaleUnit: false, barcode: "8999999500012" },
      ],
      tiers: [],
    },
  ];

  const createdProducts: Array<{
    id: string;
    sku: string;
    name: string;
    costPrice: string;
    units: Array<{ id: string; unitName: string; factorToBase: string; sellPrice: string }>;
  }> = [];

  for (const spec of productSpecs) {
    const prod = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        sku: spec.sku,
        barcode: spec.barcode,
        name: spec.name,
        category: spec.category,
        baseUnit: spec.baseUnit,
        isWeighable: spec.isWeighable,
        costPrice: spec.costPrice,
        baseSellPrice: spec.baseSellPrice,
        minStockAlert: spec.minStockAlert,
        isActive: true,
      },
    });

    const unitMap = new Map<string, string>();
    const unitList = [];
    for (const u of spec.units) {
      const createdUnit = await prisma.productUnit.create({
        data: {
          tenantId: tenant.id,
          productId: prod.id,
          unitName: u.unitName,
          barcode: u.barcode,
          factorToBase: u.factorToBase,
          sellPrice: u.sellPrice,
          isBaseUnit: u.isBaseUnit,
          isDefaultSaleUnit: u.isDefaultSaleUnit,
          isActive: true,
        },
      });
      unitMap.set(u.unitName, createdUnit.id);
      unitList.push({
        id: createdUnit.id,
        unitName: createdUnit.unitName,
        factorToBase: createdUnit.factorToBase.toFixed(3),
        sellPrice: createdUnit.sellPrice.toFixed(2),
      });
    }

    for (const t of spec.tiers) {
      await prisma.productPriceTier.create({
        data: {
          tenantId: tenant.id,
          productId: prod.id,
          productUnitId: unitMap.get(t.unitName) ?? null,
          minQty: t.minQty,
          price: t.price,
          tierLabel: t.tierLabel,
          isActive: true,
        },
      });
    }

    // Saldo & mutasi stok awal untuk Pusat & Cabang 2
    await prisma.stockBalance.createMany({
      data: [
        {
          tenantId: tenant.id,
          storeId: storePusat.id,
          productId: prod.id,
          qtyOnHand: spec.stockPusat,
          reservedQty: "0.000",
          hasShortage: false,
          version: 1,
        },
        {
          tenantId: tenant.id,
          storeId: storeCabang.id,
          productId: prod.id,
          qtyOnHand: spec.stockCabang,
          reservedQty: "0.000",
          hasShortage: false,
          version: 1,
        },
      ],
    });

    await prisma.stockMovement.createMany({
      data: [
        {
          tenantId: tenant.id,
          storeId: storePusat.id,
          productId: prod.id,
          movementType: "OPENING_STOCK",
          qtyDeltaBase: spec.stockPusat,
          qtyBeforeBase: "0.000",
          qtyAfterBase: spec.stockPusat,
          unitCost: spec.costPrice,
          referenceType: "INITIAL",
          createdByUserId: userRecords.OWNER.id,
          notes: "Stok awal pembukaan katalog demo",
          occurredAt: daysAgoUtc(8, 8, 0),
        },
        {
          tenantId: tenant.id,
          storeId: storeCabang.id,
          productId: prod.id,
          movementType: "OPENING_STOCK",
          qtyDeltaBase: spec.stockCabang,
          qtyBeforeBase: "0.000",
          qtyAfterBase: spec.stockCabang,
          unitCost: spec.costPrice,
          referenceType: "INITIAL",
          createdByUserId: userRecords.OWNER.id,
          notes: "Stok awal Cabang Pasar Baru",
          occurredAt: daysAgoUtc(8, 8, 15),
        },
      ],
    });

    createdProducts.push({
      id: prod.id,
      sku: prod.sku,
      name: prod.name,
      costPrice: spec.costPrice,
      units: unitList,
    });
  }

  // 6. Buat Shift Kasir (2 shift tertutup + 1 shift aktif hari ini)
  const shiftClosed1 = await prisma.cashierShift.create({
    data: {
      tenantId: tenant.id,
      storeId: storePusat.id,
      deviceId: devPusat.id,
      openedByUserId: userRecords.CASHIER.id,
      closedByUserId: userRecords.CASHIER.id,
      shiftNumber: `SHF-PST-${getJakartaDateSegment(daysAgoUtc(2, 8, 0))}-001`,
      status: "CLOSED",
      openingCash: "200000.00",
      expectedCash: "865000.00",
      closingCashActual: "865000.00",
      cashDifference: "0.00",
      totalSalesCount: 4,
      totalSalesAmount: "1250000.00",
      cashSalesAmount: "690000.00",
      nonCashSalesAmount: "560000.00",
      cashRefundsAmount: "0.00",
      cashInTotal: "0.00",
      cashOutTotal: "25000.00",
      openingNotes: "Shift Pagi — Modal receh Rp 200.000",
      closingNotes: "Laci cocok 100%, setoran diserahkan ke Owner",
      openedAt: daysAgoUtc(2, 8, 0),
      closedAt: daysAgoUtc(2, 17, 30),
    },
  });

  await prisma.shiftCashMovement.create({
    data: {
      tenantId: tenant.id,
      storeId: storePusat.id,
      shiftId: shiftClosed1.id,
      actorUserId: userRecords.CASHIER.id,
      movementType: "CASH_OUT",
      amount: "25000.00",
      reason: "Beli plastik kresek & lakban dus",
      occurredAt: daysAgoUtc(2, 11, 20),
    },
  });

  const shiftActiveToday = await prisma.cashierShift.create({
    data: {
      tenantId: tenant.id,
      storeId: storePusat.id,
      deviceId: devPusat.id,
      openedByUserId: userRecords.CASHIER.id,
      shiftNumber: `SHF-PST-${getJakartaDateSegment(new Date())}-001`,
      status: "OPEN",
      openingCash: "250000.00",
      openingNotes: "Shift Hari Ini — Siap layani grosir & eceran",
      openedAt: daysAgoUtc(0, 8, 0),
    },
  });

  await prisma.shiftCashMovement.create({
    data: {
      tenantId: tenant.id,
      storeId: storePusat.id,
      shiftId: shiftActiveToday.id,
      actorUserId: userRecords.CASHIER.id,
      movementType: "CASH_OUT",
      amount: "15000.00",
      reason: "Beli es batu & air galon toko",
      occurredAt: daysAgoUtc(0, 9, 15),
    },
  });

  // 7. Buat Histori 7 Hari Penjualan Realistis (termasuk grosir, split payment, partial return, void)
  const indomie = createdProducts[0];
  const minyak = createdProducts[1];
  const beras = createdProducts[2];
  const gula = createdProducts[3];
  const kopi = createdProducts[4];
  const teh = createdProducts[5];

  const indomieDus = indomie.units.find((u) => u.unitName === "Dus")!;
  const indomiePcs = indomie.units.find((u) => u.unitName === "PCS")!;
  const minyakDus = minyak.units.find((u) => u.unitName === "Dus")!;
  const minyakPcs = minyak.units.find((u) => u.unitName === "PCS")!;
  const berasKarung = beras.units.find((u) => u.unitName === "Karung 25Kg")!;
  const berasKg = beras.units.find((u) => u.unitName === "KG")!;
  const gulaKg = gula.units.find((u) => u.unitName === "KG")!;
  const kopiRenceng = kopi.units.find((u) => u.unitName === "Renceng")!;
  const tehDus = teh.units.find((u) => u.unitName === "Dus")!;

  interface SeedSaleSpec {
    daysAgo: number;
    hourWib: number;
    seq: number;
    store: typeof storePusat;
    device: typeof devPusat;
    cashierId: string;
    shiftId: string | null;
    customerId: string | null;
    status?: "COMPLETED" | "VOIDED" | "PARTIAL_RETURN";
    lines: Array<{
      product: (typeof createdProducts)[number];
      unit: (typeof createdProducts)[number]["units"][number];
      qty: string;
      unitPrice?: string;
    }>;
    payments: Array<{ method: "CASH" | "QRIS" | "TRANSFER"; amount: string }>;
    notes?: string;
  }

  const saleSpecs: SeedSaleSpec[] = [
    // 6 hari lalu
    {
      daysAgo: 6,
      hourWib: 10,
      seq: 1,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: null,
      customerId: customers[0].id,
      lines: [
        { product: indomie, unit: indomieDus, qty: "5.000", unitPrice: "115000.00" },
        { product: minyak, unit: minyakDus, qty: "2.000" },
      ],
      payments: [{ method: "TRANSFER", amount: "999000.00" }],
      notes: "Kulakan mingguan Warung Ibu Sari",
    },
    // 5 hari lalu
    {
      daysAgo: 5,
      hourWib: 11,
      seq: 1,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: null,
      customerId: customers[1].id,
      lines: [
        { product: beras, unit: berasKarung, qty: "2.000" },
        { product: gula, unit: gulaKg, qty: "10.000", unitPrice: "17200.00" },
      ],
      payments: [{ method: "CASH", amount: "900000.00" }],
    },
    // 4 hari lalu (Cabang 2)
    {
      daysAgo: 4,
      hourWib: 14,
      seq: 1,
      store: storeCabang,
      device: devCabang,
      cashierId: userRecords.OWNER.id,
      shiftId: null,
      customerId: customers[2].id,
      lines: [
        { product: kopi, unit: kopiRenceng, qty: "6.000", unitPrice: "15800.00" },
        { product: teh, unit: tehDus, qty: "3.000", unitPrice: "69000.00" },
      ],
      payments: [{ method: "QRIS", amount: "301800.00" }],
    },
    // 3 hari lalu
    {
      daysAgo: 3,
      hourWib: 9,
      seq: 1,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: null,
      customerId: customers[4].id,
      lines: [
        { product: minyak, unit: minyakDus, qty: "3.000", unitPrice: "206000.00" },
        { product: beras, unit: berasKarung, qty: "1.000" },
      ],
      payments: [{ method: "TRANSFER", amount: "973000.00" }],
    },
    // 2 hari lalu (terhubung shiftClosed1)
    {
      daysAgo: 2,
      hourWib: 10,
      seq: 1,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: shiftClosed1.id,
      customerId: customers[0].id,
      lines: [
        { product: indomie, unit: indomieDus, qty: "3.000" },
        { product: teh, unit: tehDus, qty: "2.000" },
      ],
      payments: [{ method: "CASH", amount: "500000.00" }],
    },
    {
      daysAgo: 2,
      hourWib: 15,
      seq: 2,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: shiftClosed1.id,
      customerId: null,
      lines: [
        { product: beras, unit: berasKg, qty: "5.000" },
        { product: minyak, unit: minyakPcs, qty: "2.000" },
        { product: gula, unit: gulaKg, qty: "2.500" },
      ],
      payments: [{ method: "QRIS", amount: "157000.00" }],
    },
    // 1 hari lalu (termasuk 1 VOID)
    {
      daysAgo: 1,
      hourWib: 11,
      seq: 1,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: null,
      customerId: customers[3].id,
      lines: [
        { product: indomie, unit: indomieDus, qty: "6.000", unitPrice: "115000.00" },
        { product: kopi, unit: kopiRenceng, qty: "5.000", unitPrice: "15800.00" },
      ],
      payments: [
        { method: "CASH", amount: "300000.00" },
        { method: "TRANSFER", amount: "469000.00" },
      ],
      notes: "Split payment Tunai + Transfer BCA",
    },
    {
      daysAgo: 1,
      hourWib: 16,
      seq: 2,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: null,
      customerId: null,
      status: "VOIDED",
      lines: [{ product: minyak, unit: minyakPcs, qty: "4.000" }],
      payments: [{ method: "CASH", amount: "100000.00" }],
      notes: "[VOID: Pembeli batal ganti merek lain]",
    },
    // Hari ini (terhubung shiftActiveToday!)
    {
      daysAgo: 0,
      hourWib: 9,
      seq: 1,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: shiftActiveToday.id,
      customerId: customers[0].id,
      status: "PARTIAL_RETURN",
      lines: [
        { product: indomie, unit: indomieDus, qty: "5.000", unitPrice: "115000.00" },
        { product: gula, unit: gulaKg, qty: "4.000" },
      ],
      payments: [{ method: "CASH", amount: "650000.00" }],
      notes: "Pesanan pagi Warung Ibu Sari (1 dus penyok diretur)",
    },
    {
      daysAgo: 0,
      hourWib: 10,
      seq: 2,
      store: storePusat,
      device: devPusat,
      cashierId: userRecords.CASHIER.id,
      shiftId: shiftActiveToday.id,
      customerId: null,
      lines: [
        { product: indomie, unit: indomiePcs, qty: "5.000" },
        { product: minyak, unit: minyakPcs, qty: "2.000" },
        { product: beras, unit: berasKg, qty: "3.500" },
      ],
      payments: [{ method: "QRIS", amount: "107000.00" }],
    },
  ];

  for (const spec of saleSpecs) {
    const soldAt = daysAgoUtc(spec.daysAgo, spec.hourWib, 10 + spec.seq * 5);
    const dateSeg = getJakartaDateSegment(soldAt);
    const receiptNumber = `INV-${spec.store.code}-${dateSeg}-${spec.device.deviceCode}-${String(spec.seq).padStart(4, "0")}`;

    let subtotal = new Decimal(0);
    const preparedItems = spec.lines.map((line) => {
      const qtyDec = new Decimal(line.qty);
      const factorDec = new Decimal(line.unit.factorToBase);
      const qtyBase = qtyDec.mul(factorDec).toDecimalPlaces(3);
      const unitPriceDec = new Decimal(line.unitPrice ?? line.unit.sellPrice);
      const unitCostDec = new Decimal(line.product.costPrice)
        .mul(factorDec)
        .toDecimalPlaces(2);
      const lineTotal = qtyDec.mul(unitPriceDec).toDecimalPlaces(2);
      subtotal = subtotal.plus(lineTotal);
      return {
        tenantId: tenant.id,
        storeId: spec.store.id,
        productId: line.product.id,
        productUnitId: line.unit.id,
        productNameSnapshot: line.product.name,
        skuSnapshot: line.product.sku,
        unitNameSnapshot: line.unit.unitName,
        factorToBaseSnapshot: factorDec.toFixed(3),
        qty: qtyDec.toFixed(3),
        qtyBase: qtyBase.toFixed(3),
        unitPriceSnapshot: unitPriceDec.toFixed(2),
        costPriceSnapshot: unitCostDec.toFixed(2),
        discountAmount: "0.00",
        lineTotal: lineTotal.toFixed(2),
      };
    });

    const paidTotal = spec.payments.reduce(
      (acc, p) => acc.plus(new Decimal(p.amount)),
      new Decimal(0),
    );
    const changeTotal = Decimal.max(
      new Decimal(0),
      paidTotal.minus(subtotal),
    ).toDecimalPlaces(2);

    const createdSale = await prisma.sale.create({
      data: {
        tenantId: tenant.id,
        storeId: spec.store.id,
        deviceId: spec.device.id,
        shiftId: spec.shiftId,
        cashierUserId: spec.cashierId,
        customerId: spec.customerId,
        receiptNumber,
        status: spec.status ?? "COMPLETED",
        paymentStatus: "PAID",
        subtotal: subtotal.toFixed(2),
        discountTotal: "0.00",
        taxTotal: "0.00",
        grandTotal: subtotal.toFixed(2),
        paidTotal: paidTotal.toFixed(2),
        changeTotal: changeTotal.toFixed(2),
        hasStockShortage: false,
        notes: spec.notes ?? null,
        soldAt,
        syncedAt: soldAt,
        items: { create: preparedItems },
        payments: {
          create: spec.payments.map((p) => ({
            tenantId: tenant.id,
            storeId: spec.store.id,
            paymentMethod: p.method,
            amount: p.amount,
            paidAt: soldAt,
          })),
        },
      },
      include: { items: true },
    });

    // Jika PARTIAL_RETURN, buat 1 data SaleReturn realistis (1 Dus Indomie diretur)
    if (spec.status === "PARTIAL_RETURN" && createdSale.items[0]) {
      const targetItem = createdSale.items[0];
      await prisma.saleReturn.create({
        data: {
          tenantId: tenant.id,
          storeId: spec.store.id,
          saleId: createdSale.id,
          shiftId: spec.shiftId,
          deviceId: spec.device.id,
          processedByUserId: userRecords.OWNER.id,
          returnNumber: `RET-${spec.store.code}-${dateSeg}-0001`,
          refundMethod: "CASH",
          refundTotal: targetItem.unitPriceSnapshot.toFixed(2),
          reason: "1 dus kemasan penyok saat muat",
          returnedAt: daysAgoUtc(0, 9, 45),
          items: {
            create: [
              {
                tenantId: tenant.id,
                storeId: spec.store.id,
                saleItemId: targetItem.id,
                productId: targetItem.productId,
                productNameSnapshot: targetItem.productNameSnapshot,
                skuSnapshot: targetItem.skuSnapshot,
                unitNameSnapshot: targetItem.unitNameSnapshot,
                factorToBaseSnapshot: targetItem.factorToBaseSnapshot,
                qty: "1.000",
                qtyBase: targetItem.factorToBaseSnapshot,
                unitPriceSnapshot: targetItem.unitPriceSnapshot,
                costPriceSnapshot: targetItem.costPriceSnapshot,
                refundAmount: targetItem.unitPriceSnapshot,
              },
            ],
          },
        },
      });
    }
  }

  // 8. Contoh log Transfer Stok & Audit Log untuk demo
  const transferRef = randomUUID();
  await prisma.stockMovement.createMany({
    data: [
      {
        tenantId: tenant.id,
        storeId: storePusat.id,
        productId: indomie.id,
        movementType: "TRANSFER_OUT",
        qtyDeltaBase: "-80.000",
        qtyBeforeBase: "720.000",
        qtyAfterBase: "640.000",
        unitCost: indomie.costPrice,
        referenceType: "TRANSFER",
        referenceId: transferRef,
        createdByUserId: userRecords.OWNER.id,
        notes: "Transfer keluar ke [CBG2] Cabang Pasar Baru (2 Dus) — SJ-DEMO-01",
        occurredAt: daysAgoUtc(1, 9, 0),
      },
      {
        tenantId: tenant.id,
        storeId: storeCabang.id,
        productId: indomie.id,
        movementType: "TRANSFER_IN",
        qtyDeltaBase: "80.000",
        qtyBeforeBase: "160.000",
        qtyAfterBase: "240.000",
        unitCost: indomie.costPrice,
        referenceType: "TRANSFER",
        referenceId: transferRef,
        createdByUserId: userRecords.OWNER.id,
        notes: "Transfer masuk dari [PST] Gudang & Toko Pusat (2 Dus) — SJ-DEMO-01",
        occurredAt: daysAgoUtc(1, 9, 0),
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      tenantId: tenant.id,
      storeId: storePusat.id,
      actorUserId: userRecords.OWNER.id,
      action: "DEMO_WORKSPACE_SEEDED",
      entityType: "TENANT",
      entityId: tenant.id,
      metadata: JSON.stringify({
        tenantSlug: DEMO_TENANT_SLUG,
        storesCount: 2,
        productsCount: createdProducts.length,
        customersCount: customers.length,
        salesCount: saleSpecs.length,
      }),
    },
  });

  console.log("\n✅ Lingkungan Demo GrosirPOS siap digunakan untuk presentasi klien!");
  console.log("---------------------------------------------------------------");
  console.log("Toko Demo : Agen Sembako Berkah Jaya (Demo) [slug: agen-berkah-demo]");
  console.log("Cabang    : [PST] Gudang & Toko Pusat  |  [CBG2] Cabang Pasar Baru");
  console.log("Password  : Demo1234! (berlaku untuk semua akun demo)");
  console.log("Akun Owner: demo.owner@grosirpos.id");
  console.log("Akun Kasir: demo.kasir@grosirpos.id");
  console.log("Akun Gudang: demo.gudang@grosirpos.id");
  console.log("---------------------------------------------------------------\n");
}

main()
  .catch((err) => {
    console.error("Gagal menjalankan demo seeder:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
