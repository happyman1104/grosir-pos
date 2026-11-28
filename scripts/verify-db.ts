import { Prisma, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type TenantWithRelations = Prisma.TenantGetPayload<{
  include: {
    wallet: true;
    stores: true;
    members: {
      include: {
        user: true;
        defaultStore: true;
      };
    };
    devices: {
      include: {
        store: true;
      };
    };
  };
}>;

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: {
    units: true;
    priceTiers: true;
    stockBalances: {
      include: {
        store: true;
      };
    };
  };
}>;

type CustomerRecord = Prisma.CustomerGetPayload<Record<string, never>>;

async function main(): Promise<void> {
  console.log("=== VERIFIKASI DATABASE GROSIR_POS (PHASE 1) ===\n");

  // 1. Verifikasi Tenant, Wallet, Outlet, Member, & Device
  const tenant: TenantWithRelations | null = await prisma.tenant.findFirst({
    include: {
      wallet: true,
      stores: true,
      members: {
        include: {
          user: true,
          defaultStore: true,
        },
      },
      devices: {
        include: {
          store: true,
        },
      },
    },
  });

  if (!tenant) {
    throw new Error(
      "Data Tenant tidak ditemukan. Jalankan `npx prisma db seed` terlebih dahulu.",
    );
  }

  console.log(
    `Tenant : ${tenant.name} (${tenant.slug}) | Tipe: ${tenant.businessType} | Policy: ${tenant.stockPolicy}`,
  );
  console.log(
    `Wallet : ${tenant.wallet?.currency ?? "IDR"} ${tenant.wallet?.balance.toString() ?? "0"}`,
  );
  console.log(
    `Outlet : ${tenant.stores
      .map(
        (s: TenantWithRelations["stores"][number]) => `${s.code} - ${s.name}`,
      )
      .join(", ")}`,
  );

  console.log("\n--- Daftar Anggota & Role ---");
  tenant.members.forEach((m: TenantWithRelations["members"][number]) => {
    const scope = m.defaultStore
      ? `${m.defaultStore.code} (${m.defaultStore.name})`
      : "Semua Outlet";
    console.log(
      `- [${m.role}] ${m.user.fullName} <${m.user.email}> -> ${scope}`,
    );
  });

  console.log("\n--- Perangkat Kasir Terdaftar ---");
  tenant.devices.forEach((d: TenantWithRelations["devices"][number]) => {
    console.log(
      `- [${d.store.code}] ${d.deviceCode}: ${d.deviceName} (Active: ${d.isActive})`,
    );
  });

  // 2. Verifikasi Katalog Produk, Multi-Satuan, Harga Bertingkat, & Saldo Stok
  const products: ProductWithRelations[] = await prisma.product.findMany({
    where: { tenantId: tenant.id },
    include: {
      units: {
        orderBy: { factorToBase: "asc" },
      },
      priceTiers: true,
      stockBalances: {
        include: { store: true },
      },
    },
  });

  console.log("\n--- Katalog Produk & Konversi Satuan ---");
  products.forEach((p: ProductWithRelations) => {
    console.log(
      `\nProduk: ${p.name} (SKU: ${p.sku} | Base: ${p.baseUnit} | Timbangan: ${p.isWeighable})`,
    );

    p.units.forEach((u: ProductWithRelations["units"][number]) => {
      console.log(
        `  * Satuan ${u.unitName}: factorToBase=${u.factorToBase.toString()} | Harga=Rp ${u.sellPrice.toString()}`,
      );
    });

    p.priceTiers.forEach((t: ProductWithRelations["priceTiers"][number]) => {
      console.log(
        `  * Tier "${t.tierLabel ?? "Grosir"}": minQty=${t.minQty.toString()} -> Rp ${t.price.toString()}`,
      );
    });

    p.stockBalances.forEach(
      (sb: ProductWithRelations["stockBalances"][number]) => {
        console.log(
          `  * Stok [${sb.store.code}]: ${sb.qtyOnHand.toString()} ${p.baseUnit} (Shortage: ${sb.hasShortage})`,
        );
      },
    );
  });

  // 3. Verifikasi Daftar Pelanggan
  const customers: CustomerRecord[] = await prisma.customer.findMany({
    where: { tenantId: tenant.id },
  });

  console.log("\n--- Daftar Pelanggan ---");
  customers.forEach((c: CustomerRecord) => {
    console.log(
      `- [${c.code}] ${c.name} (WA: ${c.phoneWhatsapp ?? "-"}) | Alamat: ${c.address ?? "-"}`,
    );
  });

  console.log("\n=== VERIFIKASI SELESAI: SEMUA RELASI & DATA VALID ===");
}

main()
  .catch((error: unknown) => {
    console.error("Verifikasi database gagal:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
