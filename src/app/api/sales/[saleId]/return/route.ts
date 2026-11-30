import { NextResponse, type NextRequest } from "next/server";
import { returnSaleSchema } from "@/features/pos/schemas";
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
    const parsed = returnSaleSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const result = await saleService.returnSaleItems(
      auth,
      saleId,
      parsed,
      ipAddress,
    );

    return NextResponse.json(
      {
        success: true,
        message: `Retur ${result.saleReturn.returnNumber} berhasil diproses dan stok dikembalikan.`,
        data: result,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
