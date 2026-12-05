import { NextResponse, type NextRequest } from "next/server";
import { cancelOnlineOrderSchema } from "@/features/o2o/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { o2oService } from "@/server/services/o2o.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { orderId } = await context.params;
    const body = await request.json();
    const parsed = cancelOnlineOrderSchema.parse(body);

    const cancelled = await o2oService.cancelOrder(
      auth,
      orderId,
      parsed,
      extractClientIpOrNull(request.headers),
    );

    return NextResponse.json({
      success: true,
      message: `Pesanan ${cancelled.orderNumber} berhasil dibatalkan.`,
      data: cancelled,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
