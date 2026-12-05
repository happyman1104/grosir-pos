import type { Metadata } from "next";
import type { ReactNode } from "react";
import { buildShopOpenGraphMetadata } from "@/features/o2o/storefront-access";
import { prisma } from "@/infrastructure/database/prisma";

interface ShopTenantLayoutProps {
  children: ReactNode;
  params: Promise<{ tenantSlug: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}): Promise<Metadata> {
  const { tenantSlug } = await params;
  const slug = tenantSlug.trim().toLowerCase();

  const tenant = await prisma.tenant.findFirst({
    where: { slug, isActive: true },
    select: {
      slug: true,
      name: true,
      tagline: true,
      city: true,
      stores: {
        where: { isActive: true, isOnlineEnabled: true },
        select: { id: true },
      },
    },
  });

  if (!tenant) {
    return {
      title: "Etalase Toko Tidak Ditemukan",
      description: "Tautan toko online yang Anda buka tidak tersedia.",
    };
  }

  return buildShopOpenGraphMetadata({
    tenantSlug: tenant.slug,
    tenantName: tenant.name,
    tagline: tenant.tagline,
    city: tenant.city,
    activeOnlineStoreCount: tenant.stores.length,
  });
}

export default function ShopTenantLayout({ children }: ShopTenantLayoutProps) {
  return children;
}
