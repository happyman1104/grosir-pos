import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, nowUtc } from "@/lib/date";
import type {
  CustomerDetailDTO,
  CustomerDTO,
  CustomerPurchaseHistoryItemDTO,
} from "@/types/customer";
import type { PaymentMethod, SaleStatus } from "@/types/enums";

interface CustomerPurchaseStats {
  totalTransactions: number;
  totalSpent: string;
  lastPurchaseAt: Date | null;
}

function serializeCustomer(
  customer: {
    id: string;
    code: string;
    name: string;
    phoneWhatsapp: string | null;
    address: string | null;
    isActive: boolean;
    version: number;
    createdAt: Date;
    updatedAt: Date;
  },
  stats?: CustomerPurchaseStats,
): CustomerDTO {
  return {
    id: customer.id,
    code: customer.code,
    name: customer.name,
    phoneWhatsapp: customer.phoneWhatsapp,
    address: customer.address,
    isActive: customer.isActive,
    version: customer.version,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
    totalTransactions: stats?.totalTransactions ?? 0,
    totalSpent: stats?.totalSpent ?? "0.00",
    lastPurchaseAt: stats?.lastPurchaseAt
      ? stats.lastPurchaseAt.toISOString()
      : null,
    lastPurchaseAtJakarta: stats?.lastPurchaseAt
      ? formatJakartaDateTime(stats.lastPurchaseAt)
      : null,
  };
}

export const customerRepository = {
  async listByTenant(params: {
    tenantId: string;
    search?: string;
    includeInactive?: boolean;
  }): Promise<CustomerDTO[]> {
    const keyword = params.search?.trim();

    const customers = await prisma.customer.findMany({
      where: {
        tenantId: params.tenantId,
        ...(params.includeInactive ? {} : { isActive: true }),
        ...(keyword
          ? {
              OR: [
                { name: { contains: keyword } },
                { code: { contains: keyword } },
                { phoneWhatsapp: { contains: keyword } },
                { address: { contains: keyword } },
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });

    if (customers.length === 0) {
      return [];
    }

    const customerIds = customers.map((c) => c.id);
    const aggregated = await prisma.sale.groupBy({
      by: ["customerId"],
      where: {
        tenantId: params.tenantId,
        status: "COMPLETED",
        customerId: { in: customerIds },
      },
      _count: { _all: true },
      _sum: { grandTotal: true },
      _max: { soldAt: true },
    });

    const statsMap = new Map<string, CustomerPurchaseStats>();
    for (const row of aggregated) {
      if (!row.customerId) continue;
      statsMap.set(row.customerId, {
        totalTransactions: row._count._all,
        totalSpent: row._sum.grandTotal
          ? new Decimal(row._sum.grandTotal.toString()).toFixed(2)
          : "0.00",
        lastPurchaseAt: row._max.soldAt ?? null,
      });
    }

    return customers.map((c) => serializeCustomer(c, statsMap.get(c.id)));
  },

  async findByCode(tenantId: string, code: string) {
    return prisma.customer.findUnique({
      where: {
        tenantId_code: {
          tenantId,
          code,
        },
      },
    });
  },

  async generateNextCode(tenantId: string): Promise<string> {
    const prefix = "CUST-";
    const latest = await prisma.customer.findFirst({
      where: {
        tenantId,
        code: { startsWith: prefix },
      },
      orderBy: { code: "desc" },
      select: { code: true },
    });

    let nextNum = 1;
    if (latest) {
      const parsed = Number.parseInt(latest.code.slice(prefix.length), 10);
      if (!Number.isNaN(parsed) && parsed >= 1) {
        nextNum = parsed + 1;
      }
    }

    return `${prefix}${String(nextNum).padStart(4, "0")}`;
  },

  async findByIdWithHistory(
    tenantId: string,
    customerId: string,
  ): Promise<CustomerDetailDTO | null> {
    const customer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        tenantId,
      },
    });

    if (!customer) {
      return null;
    }

    const [aggregate, recentRows] = await Promise.all([
      prisma.sale.aggregate({
        where: {
          tenantId,
          customerId: customer.id,
          status: "COMPLETED",
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
        _max: { soldAt: true },
      }),
      prisma.sale.findMany({
        where: {
          tenantId,
          customerId: customer.id,
        },
        include: {
          store: { select: { code: true, name: true } },
          cashierUser: { select: { fullName: true } },
          payments: { select: { paymentMethod: true } },
          _count: { select: { items: true } },
        },
        orderBy: [{ soldAt: "desc" }, { createdAt: "desc" }],
        take: 30,
      }),
    ]);

    const baseDto = serializeCustomer(customer, {
      totalTransactions: aggregate._count._all,
      totalSpent: aggregate._sum.grandTotal
        ? new Decimal(aggregate._sum.grandTotal.toString()).toFixed(2)
        : "0.00",
      lastPurchaseAt: aggregate._max.soldAt ?? null,
    });

    const recentSales: CustomerPurchaseHistoryItemDTO[] = recentRows.map(
      (row) => ({
        id: row.id,
        receiptNumber: row.receiptNumber,
        storeCode: row.store.code,
        storeName: row.store.name,
        cashierName: row.cashierUser.fullName,
        status: row.status as SaleStatus,
        grandTotal: row.grandTotal.toFixed(2),
        itemCount: row._count.items,
        paymentMethods: row.payments.map(
          (p) => p.paymentMethod as PaymentMethod,
        ),
        soldAt: row.soldAt.toISOString(),
        soldAtJakarta: formatJakartaDateTime(row.soldAt),
      }),
    );

    return {
      ...baseDto,
      recentSales,
    };
  },

  async createCustomer(input: {
    tenantId: string;
    storeId: string;
    actorUserId: string;
    deviceId: string | null;
    code: string;
    name: string;
    phoneWhatsapp: string | null;
    address: string | null;
    ipAddress?: string | null;
  }): Promise<CustomerDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const now = nowUtc();

      const created = await tx.customer.create({
        data: {
          tenantId: input.tenantId,
          code: input.code,
          name: input.name,
          phoneWhatsapp: input.phoneWhatsapp,
          address: input.address,
          isActive: true,
          version: 1,
        },
      });

      await tx.syncChange.create({
        data: {
          tenantId: input.tenantId,
          storeId: null,
          entityType: "CUSTOMER",
          entityId: created.id,
          changeType: "UPSERT",
          payload: JSON.stringify(created),
          changedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "CUSTOMER_CREATED",
          entityType: "CUSTOMER",
          entityId: created.id,
          metadata: JSON.stringify({
            code: created.code,
            name: created.name,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return serializeCustomer(created);
    });
  },

  async updateCustomer(input: {
    tenantId: string;
    storeId: string;
    customerId: string;
    actorUserId: string;
    deviceId: string | null;
    code: string;
    name: string;
    phoneWhatsapp: string | null;
    address: string | null;
    isActive: boolean;
    ipAddress?: string | null;
  }): Promise<CustomerDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const now = nowUtc();

      const updated = await tx.customer.update({
        where: { id: input.customerId },
        data: {
          code: input.code,
          name: input.name,
          phoneWhatsapp: input.phoneWhatsapp,
          address: input.address,
          isActive: input.isActive,
          version: { increment: 1 },
        },
      });

      await tx.syncChange.create({
        data: {
          tenantId: input.tenantId,
          storeId: null,
          entityType: "CUSTOMER",
          entityId: updated.id,
          changeType: "UPSERT",
          payload: JSON.stringify(updated),
          changedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "CUSTOMER_UPDATED",
          entityType: "CUSTOMER",
          entityId: updated.id,
          metadata: JSON.stringify({
            code: updated.code,
            name: updated.name,
            isActive: updated.isActive,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      const aggregate = await tx.sale.aggregate({
        where: {
          tenantId: input.tenantId,
          customerId: updated.id,
          status: "COMPLETED",
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
        _max: { soldAt: true },
      });

      return serializeCustomer(updated, {
        totalTransactions: aggregate._count._all,
        totalSpent: aggregate._sum.grandTotal
          ? new Decimal(aggregate._sum.grandTotal.toString()).toFixed(2)
          : "0.00",
        lastPurchaseAt: aggregate._max.soldAt ?? null,
      });
    });
  },
};
