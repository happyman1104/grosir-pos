import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { inventoryService } from "@/server/services/inventory.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext();
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId") ?? undefined;
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? Math.min(Number(limitParam) || 50, 200) : 50;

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
