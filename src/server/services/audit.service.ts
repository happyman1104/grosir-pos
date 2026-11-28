import type { AuditLogQueryInput } from "@/features/audit/schemas";
import { ForbiddenError } from "@/lib/errors";
import { auditRepository } from "@/server/repositories/audit.repository";
import type { VerifiedAuthContext } from "@/types/auth";

export const auditService = {
  async listAuditLogs(auth: VerifiedAuthContext, query: AuditLogQueryInput) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat melihat catatan Audit Log.",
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
};
