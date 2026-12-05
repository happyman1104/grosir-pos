import type { SalesReportQueryInput } from "@/features/reports/schemas";
import { ForbiddenError } from "@/lib/errors";
import { authRepository } from "@/server/repositories/auth.repository";
import { reportRepository } from "@/server/repositories/report.repository";
import type { VerifiedAuthContext } from "@/types/auth";

export const reportService = {
  async getSalesReport(
    auth: VerifiedAuthContext,
    query: SalesReportQueryInput,
    options?: { maxTransactions?: number },
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat mengakses laporan penjualan dan laba.",
      );
    }

    return reportRepository.getSalesReport({
      tenantId: auth.tenant.id,
      tenantName: auth.tenant.name,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      storeName: auth.store.name,
      scope: query.scope,
      startDate: query.startDate,
      endDate: query.endDate,
      maxTransactions: options?.maxTransactions,
    });
  },

  async logExcelExport(
    auth: VerifiedAuthContext,
    query: SalesReportQueryInput,
    transactionCount: number,
    ipAddress?: string | null,
  ) {
    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      action: "REPORT_EXPORTED_EXCEL",
      entityType: "REPORT",
      entityId: null,
      metadata: {
        scope: query.scope,
        startDate: query.startDate,
        endDate: query.endDate,
        transactionCount,
      },
      ipAddress,
    });
  },
};
