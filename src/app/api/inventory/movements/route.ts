import { NextResponse, type NextRequest } from "next/server";
import { parseMovementsLimit } from "@/features/inventory/schemas";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { inventoryService } from "@/server/services/inventory.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext();
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId") ?? undefined;
    let limit: number;
    try {
      limit = parseMovementsLimit(searchParams.get("limit"));
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : "Parameter limit tidak valid.",
        400,
      );
    }

    const movements = await inventoryService.listStoreMovements(auth, {
      productId,
      limit,
    });

    return NextResponse.json({
      success: true,
      data: movements,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
