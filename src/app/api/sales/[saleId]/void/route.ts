import { NextResponse, type NextRequest } from "next/server";
import { voidSaleSchema } from "@/features/pos/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { saleService } from "@/server/services/sale.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ saleId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });

    const { saleId } = await context.params;
    const body = await request.json();
    const parsed = voidSaleSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const voided = await saleService.voidSale(
      auth,
      saleId,
      parsed.reason,
      ipAddress,
      parsed.supervisorApprovalToken,
    );

    return NextResponse.json({
      success: true,
      message: `Transaksi ${voided.receiptNumber} berhasil dibatalkan dan stok dikembalikan.`,
      data: voided,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
