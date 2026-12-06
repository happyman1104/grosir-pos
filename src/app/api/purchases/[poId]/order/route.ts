import { NextResponse, type NextRequest } from "next/server";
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
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { poId } = await context.params;

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await purchaseRepository.markOrderedAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      poId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: `PO ${updated.poNumber} telah ditandai sebagai Dipesan ke pemasok.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
