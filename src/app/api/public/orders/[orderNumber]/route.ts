import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { o2oService } from "@/server/services/o2o.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    const { orderNumber } = await context.params;
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("t");

    const order = await o2oService.trackPublicOrder(orderNumber, token);

    return NextResponse.json({
      success: true,
      data: order,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
