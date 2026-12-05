import { NextResponse, type NextRequest } from "next/server";
import { adjustStockSchema } from "@/features/inventory/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { inventoryService } from "@/server/services/inventory.service";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const body = await request.json();
    const parsed = adjustStockSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const result = await inventoryService.recordStockAdjustment(auth, {
      productId: parsed.productId,
      productUnitId: parsed.productUnitId ?? null,
      movementType: parsed.movementType,
      qty: parsed.qty,
      unitCost:
        parsed.unitCost && parsed.unitCost !== "" ? parsed.unitCost : null,
      updateProductCost: parsed.updateProductCost,
      notes: parsed.notes ?? null,
      ipAddress,
    });

    const hppUpdatedMsg =
      result.updatedCostPrice !== null &&
      result.previousCostPrice !== null &&
      result.updatedCostPrice !== result.previousCostPrice
        ? ` HPP diperbarui (Moving Average): Rp ${Number(result.previousCostPrice).toLocaleString("id-ID")} → Rp ${Number(result.updatedCostPrice).toLocaleString("id-ID")}.`
        : "";

    return NextResponse.json({
      success: true,
      message: `Mutasi stok berhasil dicatat.${hppUpdatedMsg}`,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
