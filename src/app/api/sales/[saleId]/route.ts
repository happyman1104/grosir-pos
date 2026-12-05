import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { saleService } from "@/server/services/sale.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ saleId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { saleId } = await context.params;
    const sale = await saleService.getSaleDetail(auth, saleId);

    return NextResponse.json({
      success: true,
      data: sale,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
