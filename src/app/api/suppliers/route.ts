import { NextResponse, type NextRequest } from "next/server";
import { saveSupplierSchema } from "@/features/procurement/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { supplierRepository } from "@/server/repositories/supplier.repository";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const { searchParams } = new URL(request.url);
    const statusRaw = searchParams.get("status")?.trim().toUpperCase();
    const status: "ACTIVE" | "ARCHIVED" | "ALL" =
      statusRaw === "ARCHIVED" || statusRaw === "ALL" ? statusRaw : "ACTIVE";
    const search = searchParams.get("search") ?? undefined;

    const suppliers = await supplierRepository.listByTenant({
      tenantId: auth.tenant.id,
      status,
      search,
    });

    return NextResponse.json({
      success: true,
      data: suppliers,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const body = await request.json();
    const parsed = saveSupplierSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const supplier = await supplierRepository.create({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
      input: parsed,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Pemasok "${supplier.name}" berhasil ditambahkan.`,
        data: supplier,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
