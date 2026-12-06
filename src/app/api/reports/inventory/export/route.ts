import { NextResponse, type NextRequest } from "next/server";
import { inventoryReportQuerySchema } from "@/features/reports/schemas";
import { getJakartaDateString } from "@/lib/date";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  extractClientIpOrNull,
  reportExportLimiter,
} from "@/server/auth/rate-limit";
import { buildInventoryReportExcel } from "@/server/reports/excel-builder";
import { reportService } from "@/server/services/report.service";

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
    const parsed = inventoryReportQuerySchema.parse({
      scope: searchParams.get("scope") ?? undefined,
      deadStockDays: searchParams.get("deadStockDays") ?? undefined,
    });

    const report = await reportService.getInventoryReport(auth, parsed);
    const excelBytes = await buildInventoryReportExcel(report);

    const ipAddress = extractClientIpOrNull(request.headers);
    await reportService.logInventoryExcelExport(
      auth,
      parsed,
      report.products.length,
      ipAddress,
    );

    const scopeLabel =
      parsed.scope === "ALL_STORES" ? "SEMUA-CABANG" : auth.store.code;
    const today = getJakartaDateString();
    const filename = `Laporan-Persediaan-${scopeLabel}-${today}.xlsx`;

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
