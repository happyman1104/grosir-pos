import { NextResponse, type NextRequest } from "next/server";
import { auditLogQuerySchema } from "@/features/audit/schemas";
import { formatJakartaDateTime, getJakartaDateString, nowUtc } from "@/lib/date";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  extractClientIpOrNull,
  reportExportLimiter,
} from "@/server/auth/rate-limit";
import { buildAuditLogsExcel } from "@/server/reports/excel-builder";
import { auditService } from "@/server/services/audit.service";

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
    const parsed = auditLogQuerySchema.parse({
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      action: searchParams.get("action") || undefined,
      entityType: searchParams.get("entityType") || undefined,
      scope: searchParams.get("scope") || undefined,
      search: searchParams.get("search") || undefined,
      page: 1,
      pageSize: 30,
    });

    const ipAddress = extractClientIpOrNull(request.headers);
    const exportData = await auditService.exportAuditLogs(
      auth,
      parsed,
      ipAddress,
    );

    const scopeLabel =
      parsed.scope === "CURRENT_STORE"
        ? `[${auth.store.code}] ${auth.store.name}`
        : "Semua Cabang (Gabungan)";
    const dateRangeLabel =
      parsed.startDate && parsed.endDate
        ? `${parsed.startDate} s/d ${parsed.endDate}`
        : parsed.startDate
          ? `Mulai ${parsed.startDate}`
          : parsed.endDate
            ? `Sampai ${parsed.endDate}`
            : "Semua Waktu";

    const excelBytes = await buildAuditLogsExcel({
      meta: {
        tenantName: auth.tenant.name,
        scopeLabel,
        dateRangeLabel,
        generatedAtJakarta: formatJakartaDateTime(nowUtc()),
        totalCount: exportData.totalCount,
        exportedCount: exportData.items.length,
        truncated: exportData.truncated,
      },
      items: exportData.items,
    });

    const fileScope =
      parsed.scope === "ALL_STORES" ? "SEMUA-CABANG" : auth.store.code;
    const today = getJakartaDateString();
    const filename = `Riwayat-Aktivitas-${fileScope}-${today}.xlsx`;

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
