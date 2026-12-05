import { NextResponse, type NextRequest } from "next/server";
import { transferStockSchema } from "@/features/inventory/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { inventoryService } from "@/server/services/inventory.service";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const body = await request.json();
    const parsed = transferStockSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const result = await inventoryService.transferStock(
      auth,
      parsed,
      ipAddress,
    );

    return NextResponse.json(
      {
        success: true,
        message: `Berhasil transfer ${Number(result.qtyBase)} ${result.baseUnit} "${result.productName}" dari [${result.sourceStore.code}] ke [${result.targetStore.code}].`,
        data: result,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
