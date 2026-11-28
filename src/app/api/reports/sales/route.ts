import { NextResponse, type NextRequest } from "next/server";
import { salesReportQuerySchema } from "@/features/reports/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { reportService } from "@/server/services/report.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const { searchParams } = new URL(request.url);
    const parsed = salesReportQuerySchema.parse({
      startDate: searchParams.get("startDate") ?? undefined,
      endDate: searchParams.get("endDate") ?? undefined,
      scope: searchParams.get("scope") ?? undefined,
    });

    const report = await reportService.getSalesReport(auth, parsed);

    return NextResponse.json({
      success: true,
      data: report,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
