import { NextResponse, type NextRequest } from "next/server";
import { listOnlineOrdersQuerySchema } from "@/features/o2o/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { o2oService } from "@/server/services/o2o.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext();
    const { searchParams } = new URL(request.url);

    if (searchParams.get("summaryOnly") === "true") {
      const newCount = await o2oService.countNewStoreOrders(auth);
      return NextResponse.json({
        success: true,
        data: { newCount },
      });
    }

    const parsed = listOnlineOrdersQuerySchema.parse({
      status: searchParams.get("status") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const data = await o2oService.listStoreOrders(auth, parsed);

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
