import { NextResponse, type NextRequest } from "next/server";
import { salesReportQuerySchema } from "@/features/reports/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  extractClientIpOrNull,
  reportExportLimiter,
} from "@/server/auth/rate-limit";
import { buildSalesReportExcel } from "@/server/reports/excel-builder";
import { reportService } from "@/server/services/report.service";

const EXCEL_REPORT_MAX_TRANSACTIONS = 15000;

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const rateLimit = reportExportLimiter.consume(auth.user.id);
    if (!rateLimit.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak permintaan ekspor Excel. Silakan tunggu beberapa saat lalu coba lagi.",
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
      maxTransactions: EXCEL_REPORT_MAX_TRANSACTIONS,
    });
    const excelBytes = await buildSalesReportExcel(report);

    const ipAddress = extractClientIpOrNull(request.headers);
    await reportService.logExcelExport(
      auth,
      parsed,
      report.transactions.length,
      ipAddress,
    );

    const scopeLabel =
      parsed.scope === "ALL_STORES" ? "SEMUA-CABANG" : auth.store.code;
    const filename = `Laporan-Penjualan-${scopeLabel}-${parsed.startDate}-sd-${parsed.endDate}.xlsx`;

    return new NextResponse(excelBytes as Uint8Array<ArrayBuffer>, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
