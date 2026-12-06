import { NextResponse, type NextRequest } from "next/server";
import { cancelPurchaseOrderSchema } from "@/features/procurement/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { purchaseRepository } from "@/server/repositories/purchase.repository";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ poId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const { poId } = await context.params;
    const body = await request.json();
    const parsed = cancelPurchaseOrderSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await purchaseRepository.cancelPurchaseOrderAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      poId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      reason: parsed.reason,
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: `PO ${updated.poNumber} berhasil dibatalkan.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
