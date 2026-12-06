import { NextResponse, type NextRequest } from "next/server";
import { saveSupplierSchema } from "@/features/procurement/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { supplierRepository } from "@/server/repositories/supplier.repository";

const updateSupplierSchema = saveSupplierSchema.partial();

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ supplierId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { supplierId } = await context.params;
    const body = await request.json();
    const parsed = updateSupplierSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await supplierRepository.update({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      supplierId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
      input: parsed,
    });

    return NextResponse.json({
      success: true,
      message: `Data pemasok "${updated.name}" berhasil diperbarui.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
