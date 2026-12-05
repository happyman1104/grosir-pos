import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { o2oService } from "@/server/services/o2o.service";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const city = searchParams.get("city") ?? undefined;

    const data = await o2oService.listPublicShops({ q, city });

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
