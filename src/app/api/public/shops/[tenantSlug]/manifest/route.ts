import { NextResponse, type NextRequest } from "next/server";
import { buildShopManifestPayload } from "@/features/o2o/storefront-access";
import { prisma } from "@/infrastructure/database/prisma";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const slug = tenantSlug.trim().toLowerCase();

  const tenant = await prisma.tenant.findFirst({
    where: { slug, isActive: true },
    select: {
      slug: true,
      name: true,
      tagline: true,
    },
  });

  if (!tenant) {
    return NextResponse.json(
      { success: false, message: "Toko tidak ditemukan." },
      { status: 404 },
    );
  }

  const manifest = buildShopManifestPayload({
    tenantSlug: tenant.slug,
    tenantName: tenant.name,
    tagline: tenant.tagline,
  });

  return new NextResponse(JSON.stringify(manifest), {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
