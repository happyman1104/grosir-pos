import { NextResponse, type NextRequest } from "next/server";
import { cancelStockTransferSchema } from "@/features/procurement/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { transferRepository } from "@/server/repositories/transfer.repository";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ transferId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { transferId } = await context.params;
    const body = await request.json();
    const parsed = cancelStockTransferSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await transferRepository.cancelTransferAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      transferId,
      isManager: auth.role === "OWNER" || auth.role === "ADMIN",
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      reason: parsed.reason,
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: `Transfer ${updated.transferNumber} dibatalkan dan stok dikembalikan ke cabang asal.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
