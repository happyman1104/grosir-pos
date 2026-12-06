import type { AuditLogQueryInput } from "@/features/audit/schemas";
import { ForbiddenError } from "@/lib/errors";
import {
  AUDIT_EXPORT_MAX_ROWS,
  auditRepository,
} from "@/server/repositories/audit.repository";
import { authRepository } from "@/server/repositories/auth.repository";
import type { VerifiedAuthContext } from "@/types/auth";

export const auditService = {
  async listAuditLogs(auth: VerifiedAuthContext, query: AuditLogQueryInput) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat melihat catatan Riwayat Aktivitas.",
      );
    }

    return auditRepository.listByTenant({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      scope: query.scope,
      startDate: query.startDate,
      endDate: query.endDate,
      action: query.action || undefined,
      entityType: query.entityType || undefined,
      search: query.search || undefined,
      page: query.page,
      pageSize: query.pageSize,
    });
  },

  async exportAuditLogs(
    auth: VerifiedAuthContext,
    query: AuditLogQueryInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat mengekspor Riwayat Aktivitas.",
      );
    }

    const result = await auditRepository.listForExport({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      scope: query.scope,
      startDate: query.startDate,
      endDate: query.endDate,
      action: query.action || undefined,
      entityType: query.entityType || undefined,
      search: query.search || undefined,
      maxRows: AUDIT_EXPORT_MAX_ROWS,
    });

    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      action: "AUDIT_LOG_EXPORTED_EXCEL",
      entityType: "AUDIT_LOG",
      entityId: null,
      metadata: {
        scope: query.scope,
        startDate: query.startDate ?? null,
        endDate: query.endDate ?? null,
        actionFilter: query.action || null,
        entityTypeFilter: query.entityType || null,
        exportedRows: result.items.length,
        totalCount: result.totalCount,
      },
      ipAddress,
    });

    return result;
  },
};
