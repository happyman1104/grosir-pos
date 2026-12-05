import { NextResponse, type NextRequest } from "next/server";
import { salesReportQuerySchema } from "@/features/reports/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { reportQueryLimiter } from "@/server/auth/rate-limit";
import { reportService } from "@/server/services/report.service";

const JSON_REPORT_MAX_TRANSACTIONS = 500;

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const rateLimit = reportQueryLimiter.consume(auth.user.id);
    if (!rateLimit.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak permintaan laporan penjualan. Silakan tunggu beberapa saat lalu coba lagi.",
        rateLimit.retryAfterSeconds,
      );
    }

    const { searchParams } = new URL(request.url);
    const parsed = salesReportQuerySchema.parse({
      startDate: searchParams.get("startDate") ?? undefined,
      endDate: searchParams.get("endDate") ?? undefined,
      scope: searchParams.get("scope") ?? undefined,
    });

    const report = await reportService.getSalesReport(auth, parsed, {
      maxTransactions: JSON_REPORT_MAX_TRANSACTIONS,
    });

    return NextResponse.json({
      success: true,
      data: report,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
