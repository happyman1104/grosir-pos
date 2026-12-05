import { NextResponse, type NextRequest } from "next/server";
import { completeOnlineOrderSchema } from "@/features/o2o/schemas";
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
    const body = await request.json().catch(() => ({}));
    const parsed = completeOnlineOrderSchema.parse(body);

    const completed = await o2oService.completeOrder(
      auth,
      orderId,
      parsed,
      extractClientIpOrNull(request.headers),
    );

    return NextResponse.json({
      success: true,
      message: `Pesanan ${completed.orderNumber} selesai dan tercatat pada struk ${completed.linkedReceiptNumber ?? ""}.`,
      data: completed,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
