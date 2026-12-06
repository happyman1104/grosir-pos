import { Prisma } from "@prisma/client";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, getJakartaDayRange } from "@/lib/date";
import type { AuditLogItemDTO, AuditLogListDTO } from "@/types/audit";
import type { ReportScope } from "@/types/report";

function parseMetadata(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw };
  }
}

export const AUDIT_EXPORT_MAX_ROWS = 5000;

function buildAuditLogWhere(params: {
  tenantId: string;
  storeId: string;
  scope: ReportScope;
  startDate?: string;
  endDate?: string;
  action?: string;
  entityType?: string;
  search?: string;
}): Prisma.AuditLogWhereInput {
  const keyword = params.search?.trim();

  const createdAtFilter: Prisma.DateTimeFilter = {};
  if (params.startDate) {
    createdAtFilter.gte = getJakartaDayRange(params.startDate).start;
  }
  if (params.endDate) {
    createdAtFilter.lte = getJakartaDayRange(params.endDate).end;
  }

  return {
    tenantId: params.tenantId,
    ...(params.scope === "CURRENT_STORE" ? { storeId: params.storeId } : {}),
    ...(params.action ? { action: params.action } : {}),
    ...(params.entityType ? { entityType: params.entityType } : {}),
    ...(params.startDate || params.endDate
      ? { createdAt: createdAtFilter }
      : {}),
    ...(keyword
      ? {
          OR: [
            { action: { contains: keyword } },
            { entityType: { contains: keyword } },
            { metadata: { contains: keyword } },
            { ipAddress: { contains: keyword } },
            { actorUser: { fullName: { contains: keyword } } },
            { actorUser: { email: { contains: keyword } } },
          ],
        }
      : {}),
  };
}

export const auditRepository = {
  async listByTenant(params: {
    tenantId: string;
    storeId: string;
    scope: ReportScope;
    startDate?: string;
    endDate?: string;
    action?: string;
    entityType?: string;
    search?: string;
    page: number;
    pageSize: number;
  }): Promise<AuditLogListDTO> {
    const where = buildAuditLogWhere(params);

    const skip = (params.page - 1) * params.pageSize;

    const [rows, totalCount, distinctActions, distinctEntities] =
      await Promise.all([
        prisma.auditLog.findMany({
          where,
          include: {
            store: { select: { code: true, name: true } },
            actorUser: { select: { fullName: true, email: true } },
            device: { select: { deviceCode: true } },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: params.pageSize,
        }),
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({
          where: { tenantId: params.tenantId },
          distinct: ["action"],
          select: { action: true },
          orderBy: { action: "asc" },
        }),
        prisma.auditLog.findMany({
          where: { tenantId: params.tenantId },
          distinct: ["entityType"],
          select: { entityType: true },
          orderBy: { entityType: "asc" },
        }),
      ]);

    const items: AuditLogItemDTO[] = rows.map((row) => ({
      id: row.id,
      storeId: row.storeId,
      storeCode: row.store?.code ?? null,
      storeName: row.store?.name ?? null,
      actorUserId: row.actorUserId,
      actorName: row.actorUser?.fullName ?? null,
      actorEmail: row.actorUser?.email ?? null,
      deviceCode: row.device?.deviceCode ?? null,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      metadata: parseMetadata(row.metadata),
      ipAddress: row.ipAddress,
      createdAt: row.createdAt.toISOString(),
      createdAtJakarta: formatJakartaDateTime(row.createdAt),
    }));

    const totalPages = Math.max(1, Math.ceil(totalCount / params.pageSize));

    return {
      items,
      totalCount,
      page: params.page,
      pageSize: params.pageSize,
      totalPages,
      scope: params.scope,
      availableActions: distinctActions.map((a) => a.action),
      availableEntityTypes: distinctEntities.map((e) => e.entityType),
    };
  },

  async listForExport(params: {
    tenantId: string;
    storeId: string;
    scope: ReportScope;
    startDate?: string;
    endDate?: string;
    action?: string;
    entityType?: string;
    search?: string;
    maxRows?: number;
  }): Promise<{
    items: AuditLogItemDTO[];
    totalCount: number;
    truncated: boolean;
  }> {
    const where = buildAuditLogWhere(params);
    const limit = Math.min(
      Math.max(1, params.maxRows ?? AUDIT_EXPORT_MAX_ROWS),
      AUDIT_EXPORT_MAX_ROWS,
    );

    const [rows, totalCount] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          store: { select: { code: true, name: true } },
          actorUser: { select: { fullName: true, email: true } },
          device: { select: { deviceCode: true } },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    const items: AuditLogItemDTO[] = rows.map((row) => ({
      id: row.id,
      storeId: row.storeId,
      storeCode: row.store?.code ?? null,
      storeName: row.store?.name ?? null,
      actorUserId: row.actorUserId,
      actorName: row.actorUser?.fullName ?? null,
      actorEmail: row.actorUser?.email ?? null,
      deviceCode: row.device?.deviceCode ?? null,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      metadata: parseMetadata(row.metadata),
      ipAddress: row.ipAddress,
      createdAt: row.createdAt.toISOString(),
      createdAtJakarta: formatJakartaDateTime(row.createdAt),
    }));

    return {
      items,
      totalCount,
      truncated: totalCount > items.length,
    };
  },
};
