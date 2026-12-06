import { NextResponse, type NextRequest } from "next/server";
import { receiveStockTransferSchema } from "@/features/procurement/schemas";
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
    const parsed = receiveStockTransferSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await transferRepository.receiveTransferAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      transferId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      notes: parsed.notes ?? null,
      ipAddress,
      items: parsed.items,
    });

    return NextResponse.json({
      success: true,
      message: `Penerimaan transfer ${updated.transferNumber} berhasil dikonfirmasi.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
