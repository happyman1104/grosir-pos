import { NextResponse, type NextRequest } from "next/server";
import { updateOrderStatusSchema } from "@/features/o2o/schemas";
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
      allowedRoles: ["OWNER", "ADMIN", "CASHIER", "STOCK_KEEPER"],
    });
    const { orderId } = await context.params;
    const body = await request.json();
    const parsed = updateOrderStatusSchema.parse(body);

    const updated = await o2oService.updateOrderStatus(
      auth,
      orderId,
      parsed,
      extractClientIpOrNull(request.headers),
    );

    return NextResponse.json({
      success: true,
      message: `Status pesanan ${updated.orderNumber} diperbarui menjadi ${updated.status}.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
