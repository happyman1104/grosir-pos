import type { ReportScope } from "./report";

export interface AuditLogItemDTO {
  id: string;
  storeId: string | null;
  storeCode: string | null;
  storeName: string | null;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  deviceCode: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  createdAtJakarta: string;
}

export interface AuditLogListDTO {
  items: AuditLogItemDTO[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  scope: ReportScope;
  availableActions: string[];
  availableEntityTypes: string[];
}
