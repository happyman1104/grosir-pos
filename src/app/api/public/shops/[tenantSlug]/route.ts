import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { o2oService } from "@/server/services/o2o.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  try {
    const { tenantSlug } = await context.params;
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get("storeId") ?? undefined;

    const data = await o2oService.getPublicStorefront(tenantSlug, storeId);

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
