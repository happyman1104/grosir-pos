import { NextResponse, type NextRequest } from "next/server";
import { salesReportQuerySchema } from "@/features/reports/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { buildSalesReportExcel } from "@/server/reports/excel-builder";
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
    const excelBytes = await buildSalesReportExcel(report);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    await reportService.logExcelExport(
      auth,
      parsed,
      report.transactions.length,
      ipAddress,
    );

    const scopeLabel =
      parsed.scope === "ALL_STORES" ? "SEMUA-CABANG" : auth.store.code;
    const filename = `Laporan-Penjualan-${scopeLabel}-${parsed.startDate}-sd-${parsed.endDate}.xlsx`;

    return new NextResponse(Buffer.from(excelBytes), {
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
