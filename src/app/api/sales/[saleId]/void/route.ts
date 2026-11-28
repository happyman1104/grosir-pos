import { NextResponse, type NextRequest } from "next/server";
import { voidSaleSchema } from "@/features/pos/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { saleService } from "@/server/services/sale.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ saleId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const { saleId } = await context.params;
    const body = await request.json();
    const parsed = voidSaleSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const voided = await saleService.voidSale(
      auth,
      saleId,
      parsed.reason,
      ipAddress,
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
