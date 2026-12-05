import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, nowUtc } from "@/lib/date";
import { ConflictError } from "@/lib/errors";
import { runWithTransactionRetry } from "@/lib/retry";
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

export function serializeCustomer(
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

async function generateNextCustomerCodeInTx(
  db: Prisma.TransactionClient | typeof prisma,
  tenantId: string,
): Promise<string> {
  const prefix = "CUST-";
  const rows = await db.$queryRaw<Array<{ code: string }>>`
    SELECT code
    FROM customers
    WHERE tenantId = ${tenantId}
      AND code LIKE 'CUST-%'
      AND code REGEXP '^CUST-[0-9]+$'
    ORDER BY CHAR_LENGTH(code) DESC, code DESC
    LIMIT 1
  `;

  let nextNum = 1;
  const latest = rows[0];
  if (latest) {
    const parsed = Number.parseInt(latest.code.slice(prefix.length), 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      nextNum = parsed + 1;
    }
  }

  return `${prefix}${String(nextNum).padStart(4, "0")}`;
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
    const [aggregated, customerReturns] = await Promise.all([
      prisma.sale.groupBy({
        by: ["customerId"],
        where: {
          tenantId: params.tenantId,
          status: { in: ["COMPLETED", "PARTIAL_RETURN"] },
          customerId: { in: customerIds },
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
        _max: { soldAt: true },
      }),
      prisma.saleReturn.findMany({
        where: {
          tenantId: params.tenantId,
          sale: {
            customerId: { in: customerIds },
            status: { in: ["COMPLETED", "PARTIAL_RETURN"] },
          },
        },
        select: {
          refundTotal: true,
          sale: { select: { customerId: true } },
        },
      }),
    ]);

    const refundByCustomer = new Map<string, Decimal>();
    for (const ret of customerReturns) {
      const cid = ret.sale.customerId;
      if (!cid) continue;
      const prev = refundByCustomer.get(cid) ?? new Decimal(0);
      refundByCustomer.set(
        cid,
        prev.plus(new Decimal(ret.refundTotal.toString())),
      );
    }

    const statsMap = new Map<string, CustomerPurchaseStats>();
    for (const row of aggregated) {
      if (!row.customerId) continue;
      const grossSpent = row._sum.grandTotal
        ? new Decimal(row._sum.grandTotal.toString())
        : new Decimal(0);
      const refunded = refundByCustomer.get(row.customerId) ?? new Decimal(0);
      const netSpent = Decimal.max(new Decimal(0), grossSpent.minus(refunded));
      statsMap.set(row.customerId, {
        totalTransactions: row._count._all,
        totalSpent: netSpent.toFixed(2),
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
    return generateNextCustomerCodeInTx(prisma, tenantId);
  },

  async generateNextCodeInTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
  ): Promise<string> {
    return generateNextCustomerCodeInTx(tx, tenantId);
  },

  async findByIdWithHistory(
    tenantId: string,
    customerId: string,
    options?: {
      storeId?: string;
      canSwitchStore?: boolean;
    },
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

    const restrictStoreFilter =
      options && !options.canSwitchStore && options.storeId
        ? { storeId: options.storeId }
        : {};

    const [aggregate, returnAggregate, recentRows] = await Promise.all([
      prisma.sale.aggregate({
        where: {
          tenantId,
          customerId: customer.id,
          status: { in: ["COMPLETED", "PARTIAL_RETURN"] },
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
        _max: { soldAt: true },
      }),
      prisma.saleReturn.aggregate({
        where: {
          tenantId,
          sale: {
            customerId: customer.id,
            status: { in: ["COMPLETED", "PARTIAL_RETURN"] },
          },
        },
        _sum: { refundTotal: true },
      }),
      prisma.sale.findMany({
        where: {
          tenantId,
          customerId: customer.id,
          ...restrictStoreFilter,
        },
        include: {
          store: { select: { code: true, name: true } },
          cashierUser: { select: { fullName: true } },
          payments: { select: { paymentMethod: true } },
          returns: { select: { refundTotal: true } },
          _count: { select: { items: true } },
        },
        orderBy: [{ soldAt: "desc" }, { createdAt: "desc" }],
        take: 30,
      }),
    ]);

    const grossSpent = aggregate._sum.grandTotal
      ? new Decimal(aggregate._sum.grandTotal.toString())
      : new Decimal(0);
    const totalRefunded = returnAggregate._sum.refundTotal
      ? new Decimal(returnAggregate._sum.refundTotal.toString())
      : new Decimal(0);
    const netTotalSpent = Decimal.max(
      new Decimal(0),
      grossSpent.minus(totalRefunded),
    );

    const baseDto = serializeCustomer(customer, {
      totalTransactions: aggregate._count._all,
      totalSpent: netTotalSpent.toFixed(2),
      lastPurchaseAt: aggregate._max.soldAt ?? null,
    });

    const recentSales: CustomerPurchaseHistoryItemDTO[] = recentRows.map(
      (row) => {
        const saleRefunded = row.returns.reduce(
          (acc, ret) => acc.plus(new Decimal(ret.refundTotal.toString())),
          new Decimal(0),
        );
        const netSaleTotal = Decimal.max(
          new Decimal(0),
          new Decimal(row.grandTotal.toString()).minus(saleRefunded),
        ).toDecimalPlaces(2);

        return {
          id: row.id,
          receiptNumber: row.receiptNumber,
          storeCode: row.store.code,
          storeName: row.store.name,
          cashierName: row.cashierUser.fullName,
          status: row.status as SaleStatus,
          grandTotal: netSaleTotal.toFixed(2),
          itemCount: row._count.items,
          paymentMethods: row.payments.map(
            (p) => p.paymentMethod as PaymentMethod,
          ),
          soldAt: row.soldAt.toISOString(),
          soldAtJakarta: formatJakartaDateTime(row.soldAt),
        };
      },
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
    code?: string | null;
    name: string;
    phoneWhatsapp: string | null;
    address: string | null;
    ipAddress?: string | null;
  }): Promise<CustomerDTO> {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();
          const explicitCode = input.code?.trim().toUpperCase() || null;

          if (explicitCode) {
            const existing = await tx.customer.findUnique({
              where: {
                tenantId_code: {
                  tenantId: input.tenantId,
                  code: explicitCode,
                },
              },
              select: { id: true },
            });
            if (existing) {
              throw new ConflictError(
                `Kode pelanggan "${explicitCode}" sudah digunakan pelanggan lain.`,
              );
            }
          }

          const finalCode =
            explicitCode ??
            (await generateNextCustomerCodeInTx(tx, input.tenantId));

          const created = await tx.customer.create({
            data: {
              tenantId: input.tenantId,
              code: finalCode,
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
        }),
      {
        exhaustedMessage:
          "Terjadi pembuatan data pelanggan bersamaan. Silakan coba simpan sekali lagi.",
      },
    );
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

      const [aggregate, returnAggregate] = await Promise.all([
        tx.sale.aggregate({
          where: {
            tenantId: input.tenantId,
            customerId: updated.id,
            status: { in: ["COMPLETED", "PARTIAL_RETURN"] },
          },
          _count: { _all: true },
          _sum: { grandTotal: true },
          _max: { soldAt: true },
        }),
        tx.saleReturn.aggregate({
          where: {
            tenantId: input.tenantId,
            sale: {
              customerId: updated.id,
              status: { in: ["COMPLETED", "PARTIAL_RETURN"] },
            },
          },
          _sum: { refundTotal: true },
        }),
      ]);

      const grossSpent = aggregate._sum.grandTotal
        ? new Decimal(aggregate._sum.grandTotal.toString())
        : new Decimal(0);
      const totalRefunded = returnAggregate._sum.refundTotal
        ? new Decimal(returnAggregate._sum.refundTotal.toString())
        : new Decimal(0);
      const netSpent = Decimal.max(
        new Decimal(0),
        grossSpent.minus(totalRefunded),
      );

      return serializeCustomer(updated, {
        totalTransactions: aggregate._count._all,
        totalSpent: netSpent.toFixed(2),
        lastPurchaseAt: aggregate._max.soldAt ?? null,
      });
    });
  },
};
