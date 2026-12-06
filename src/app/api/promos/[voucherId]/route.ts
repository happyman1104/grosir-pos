import { NextResponse, type NextRequest } from "next/server";
import { savePromoVoucherSchema } from "@/features/loyalty/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ voucherId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const { voucherId } = await context.params;
    const body = await request.json();
    const parsed = savePromoVoucherSchema.innerType().partial().parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await loyaltyRepository.updateVoucher({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      voucherId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
      input: parsed,
    });

    return NextResponse.json({
      success: true,
      message: `Voucher "${updated.code}" berhasil diperbarui.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
