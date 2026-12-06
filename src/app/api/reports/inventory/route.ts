import { NextResponse, type NextRequest } from "next/server";
import { inventoryReportQuerySchema } from "@/features/reports/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { reportQueryLimiter } from "@/server/auth/rate-limit";
import { reportService } from "@/server/services/report.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const rateLimit = reportQueryLimiter.consume(auth.user.id);
    if (!rateLimit.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak permintaan laporan persediaan. Silakan tunggu beberapa saat lalu coba lagi.",
        rateLimit.retryAfterSeconds,
      );
    }

    const { searchParams } = new URL(request.url);
    const parsed = inventoryReportQuerySchema.parse({
      scope: searchParams.get("scope") ?? undefined,
      deadStockDays: searchParams.get("deadStockDays") ?? undefined,
    });

    const report = await reportService.getInventoryReport(auth, parsed);

    return NextResponse.json({
      success: true,
      data: report,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
