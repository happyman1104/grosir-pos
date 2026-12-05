import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import {
  calculateOpnameLineVariance,
  summarizeOpnameItems,
  validateOpnameCountedQty,
} from "@/features/inventory/opname";
import { prisma } from "@/infrastructure/database/prisma";
import {
  formatJakartaDateTime,
  getJakartaDateSegment,
  nowUtc,
} from "@/lib/date";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { OptimisticLockError, runWithTransactionRetry } from "@/lib/retry";
import type { StockOpnameStatus } from "@/types/enums";
import type { StockOpnameDTO } from "@/types/inventory";

type OpnameWithRelations = Prisma.StockOpnameGetPayload<{
  include: {
    store: { select: { code: true; name: true } };
    createdByUser: { select: { fullName: true } };
    completedByUser: { select: { fullName: true } };
    items: {
      include: {
        product: {
          select: {
            sku: true;
            name: true;
            category: true;
            baseUnit: true;
            isWeighable: true;
          };
        };
      };
    };
  };
}>;

const OPNAME_INCLUDE = {
  store: { select: { code: true, name: true } },
  createdByUser: { select: { fullName: true } },
  completedByUser: { select: { fullName: true } },
  items: {
    include: {
      product: {
        select: {
          sku: true,
          name: true,
          category: true,
          baseUnit: true,
          isWeighable: true,
        },
      },
    },
    orderBy: [{ product: { name: "asc" as const } }, { id: "asc" as const }],
  },
} satisfies Prisma.StockOpnameInclude;

function serializeOpname(opname: OpnameWithRelations): StockOpnameDTO {
  const summary = summarizeOpnameItems(
    opname.items.map((item) => ({
      varianceQtyBase: item.varianceQtyBase.toString(),
      varianceValue: item.varianceValue.toString(),
    })),
  );

  return {
    id: opname.id,
    storeId: opname.storeId,
    storeCode: opname.store.code,
    storeName: opname.store.name,
    opnameNumber: opname.opnameNumber,
    status: opname.status as StockOpnameStatus,
    notes: opname.notes,
    createdByUserId: opname.createdByUserId,
    createdByName: opname.createdByUser.fullName,
    completedByUserId: opname.completedByUserId,
    completedByName: opname.completedByUser?.fullName ?? null,
    completedAt: opname.completedAt ? opname.completedAt.toISOString() : null,
    completedAtJakarta: opname.completedAt
      ? formatJakartaDateTime(opname.completedAt)
      : null,
    createdAt: opname.createdAt.toISOString(),
    createdAtJakarta: formatJakartaDateTime(opname.createdAt),
    updatedAt: opname.updatedAt.toISOString(),
    itemCount: summary.itemCount,
    changedItemCount: summary.changedItemCount,
    totalPositiveVarianceQty: summary.totalPositiveVarianceQty.toFixed(3),
    totalNegativeVarianceQty: summary.totalNegativeVarianceQty.toFixed(3),
    totalVarianceValue: summary.totalVarianceValue.toFixed(2),
    items: opname.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productSku: item.product.sku,
      productName: item.product.name,
      productCategory: item.product.category,
      baseUnit: item.product.baseUnit,
      isWeighable: item.product.isWeighable,
      systemQtyBase: item.systemQtyBase.toFixed(3),
      countedQtyBase: item.countedQtyBase.toFixed(3),
      varianceQtyBase: item.varianceQtyBase.toFixed(3),
      unitCostSnapshot: item.unitCostSnapshot.toFixed(2),
      varianceValue: item.varianceValue.toFixed(2),
      notes: item.notes,
    })),
  };
}

async function generateOpnameNumber(
  tx: Prisma.TransactionClient,
  tenantId: string,
  storeCode: string,
  now: Date,
): Promise<string> {
  const datePart = getJakartaDateSegment(now);
  const cleanStore = storeCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const prefix = `OPN-${cleanStore}-${datePart}-`;

  const rows = await tx.$queryRaw<Array<{ opnameNumber: string }>>(
    Prisma.sql`
      SELECT opnameNumber
      FROM stock_opnames
      WHERE tenantId = ${tenantId}
        AND opnameNumber LIKE ${`${prefix}%`}
      ORDER BY CHAR_LENGTH(opnameNumber) DESC, opnameNumber DESC
      LIMIT 1
      FOR UPDATE
    `,
  );

  let nextSeq = 1;
  if (rows.length > 0) {
    const lastSuffix = rows[0].opnameNumber.slice(prefix.length);
    const parsed = Number.parseInt(lastSuffix, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      nextSeq = parsed + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}

export interface OpnameDraftItemInput {
  productId: string;
  countedQtyBase: string;
  notes?: string | null;
}

export const opnameRepository = {
  async listByStore(params: {
    tenantId: string;
    storeId: string;
    status?: StockOpnameStatus;
    limit?: number;
  }): Promise<StockOpnameDTO[]> {
    const rows = await prisma.stockOpname.findMany({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        ...(params.status ? { status: params.status } : {}),
      },
      include: OPNAME_INCLUDE,
      orderBy: [{ createdAt: "desc" }],
      take: params.limit ?? 50,
    });

    return rows.map(serializeOpname);
  },

  async findById(params: {
    tenantId: string;
    storeId: string;
    opnameId: string;
  }): Promise<StockOpnameDTO | null> {
    const row = await prisma.stockOpname.findFirst({
      where: {
        id: params.opnameId,
        tenantId: params.tenantId,
        storeId: params.storeId,
      },
      include: OPNAME_INCLUDE,
    });

    return row ? serializeOpname(row) : null;
  },

  async createDraft(input: {
    tenantId: string;
    storeId: string;
    storeCode: string;
    actorUserId: string;
    deviceId: string | null;
    notes?: string | null;
    items: OpnameDraftItemInput[];
    ipAddress?: string | null;
  }): Promise<StockOpnameDTO> {
    const seenIds = new Set<string>();
    for (const item of input.items) {
      if (seenIds.has(item.productId)) {
        throw new AppError(
          "Produk tidak boleh duplikat di dalam satu sesi Stock Opname.",
          400,
        );
      }
      seenIds.add(item.productId);
    }

    const createdId = await runWithTransactionRetry(() =>
      prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const now = nowUtc();
        const productIds = Array.from(seenIds);

        const [products, balances] = await Promise.all([
          tx.product.findMany({
            where: {
              tenantId: input.tenantId,
              id: { in: productIds },
            },
            select: {
              id: true,
              name: true,
              costPrice: true,
              isWeighable: true,
            },
          }),
          tx.stockBalance.findMany({
            where: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              productId: { in: productIds },
            },
            select: {
              productId: true,
              qtyOnHand: true,
            },
          }),
        ]);

        const productMap = new Map(products.map((p) => [p.id, p]));
        const balanceMap = new Map(
          balances.map((b) => [b.productId, b.qtyOnHand.toString()]),
        );

        const preparedItems = input.items.map((item) => {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new NotFoundError(
              "Salah satu produk tidak ditemukan pada tenant ini.",
            );
          }

          const check = validateOpnameCountedQty({
            countedQtyBase: item.countedQtyBase,
            isWeighable: product.isWeighable,
            productName: product.name,
          });
          if (!check.valid) {
            throw new AppError(check.message ?? "Kuantitas opname tidak valid.", 400);
          }

          const calc = calculateOpnameLineVariance({
            systemQtyBase: balanceMap.get(product.id) ?? "0",
            countedQtyBase: check.qty,
            unitCost: product.costPrice.toString(),
          });

          return {
            tenantId: input.tenantId,
            productId: product.id,
            systemQtyBase: calc.systemQtyBase.toFixed(3),
            countedQtyBase: calc.countedQtyBase.toFixed(3),
            varianceQtyBase: calc.varianceQtyBase.toFixed(3),
            unitCostSnapshot: calc.unitCost.toFixed(2),
            varianceValue: calc.varianceValue.toFixed(2),
            notes: item.notes?.trim() || null,
          };
        });

        const opnameNumber = await generateOpnameNumber(
          tx,
          input.tenantId,
          input.storeCode,
          now,
        );

        const opname = await tx.stockOpname.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            opnameNumber,
            status: "DRAFT",
            notes: input.notes?.trim() || null,
            createdByUserId: input.actorUserId,
            items: {
              create: preparedItems,
            },
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            actorUserId: input.actorUserId,
            deviceId: input.deviceId,
            action: "STOCK_OPNAME_CREATED",
            entityType: "STOCK_OPNAME",
            entityId: opname.id,
            metadata: JSON.stringify({
              opnameNumber: opname.opnameNumber,
              itemCount: preparedItems.length,
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return opname.id;
      }),
    );

    const created = await this.findById({
      tenantId: input.tenantId,
      storeId: input.storeId,
      opnameId: createdId,
    });
    if (!created) {
      throw new NotFoundError("Sesi Stock Opname tidak ditemukan setelah disimpan.");
    }
    return created;
  },

  async updateDraft(input: {
    tenantId: string;
    storeId: string;
    opnameId: string;
    actorUserId: string;
    deviceId: string | null;
    notes?: string | null;
    items: OpnameDraftItemInput[];
    ipAddress?: string | null;
  }): Promise<StockOpnameDTO> {
    const seenIds = new Set<string>();
    for (const item of input.items) {
      if (seenIds.has(item.productId)) {
        throw new AppError(
          "Produk tidak boleh duplikat di dalam satu sesi Stock Opname.",
          400,
        );
      }
      seenIds.add(item.productId);
    }

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existing = await tx.stockOpname.findFirst({
        where: {
          id: input.opnameId,
          tenantId: input.tenantId,
          storeId: input.storeId,
        },
      });
      if (!existing) {
        throw new NotFoundError("Sesi Stock Opname tidak ditemukan.");
      }
      if (existing.status !== "DRAFT") {
        throw new ConflictError(
          `Sesi Stock Opname ${existing.opnameNumber} berstatus ${existing.status} dan tidak dapat diubah lagi.`,
        );
      }

      const productIds = Array.from(seenIds);
      const [products, balances] = await Promise.all([
        tx.product.findMany({
          where: {
            tenantId: input.tenantId,
            id: { in: productIds },
          },
          select: {
            id: true,
            name: true,
            costPrice: true,
            isWeighable: true,
          },
        }),
        tx.stockBalance.findMany({
          where: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            productId: { in: productIds },
          },
          select: {
            productId: true,
            qtyOnHand: true,
          },
        }),
      ]);

      const productMap = new Map(products.map((p) => [p.id, p]));
      const balanceMap = new Map(
        balances.map((b) => [b.productId, b.qtyOnHand.toString()]),
      );

      const preparedItems = input.items.map((item) => {
        const product = productMap.get(item.productId);
        if (!product) {
          throw new NotFoundError(
            "Salah satu produk tidak ditemukan pada tenant ini.",
          );
        }

        const check = validateOpnameCountedQty({
          countedQtyBase: item.countedQtyBase,
          isWeighable: product.isWeighable,
          productName: product.name,
        });
        if (!check.valid) {
          throw new AppError(check.message ?? "Kuantitas opname tidak valid.", 400);
        }

        const calc = calculateOpnameLineVariance({
          systemQtyBase: balanceMap.get(product.id) ?? "0",
          countedQtyBase: check.qty,
          unitCost: product.costPrice.toString(),
        });

        return {
          tenantId: input.tenantId,
          opnameId: existing.id,
          productId: product.id,
          systemQtyBase: calc.systemQtyBase.toFixed(3),
          countedQtyBase: calc.countedQtyBase.toFixed(3),
          varianceQtyBase: calc.varianceQtyBase.toFixed(3),
          unitCostSnapshot: calc.unitCost.toFixed(2),
          varianceValue: calc.varianceValue.toFixed(2),
          notes: item.notes?.trim() || null,
        };
      });

      await tx.stockOpnameItem.deleteMany({
        where: { opnameId: existing.id, tenantId: input.tenantId },
      });

      await tx.stockOpnameItem.createMany({
        data: preparedItems,
      });

      await tx.stockOpname.update({
        where: { id: existing.id },
        data: {
          notes: input.notes?.trim() || null,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "STOCK_OPNAME_UPDATED",
          entityType: "STOCK_OPNAME",
          entityId: existing.id,
          metadata: JSON.stringify({
            opnameNumber: existing.opnameNumber,
            itemCount: preparedItems.length,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });
    });

    const updated = await this.findById({
      tenantId: input.tenantId,
      storeId: input.storeId,
      opnameId: input.opnameId,
    });
    if (!updated) {
      throw new NotFoundError("Sesi Stock Opname tidak ditemukan setelah diperbarui.");
    }
    return updated;
  },

  async cancelDraft(input: {
    tenantId: string;
    storeId: string;
    opnameId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
  }): Promise<StockOpnameDTO> {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existing = await tx.stockOpname.findFirst({
        where: {
          id: input.opnameId,
          tenantId: input.tenantId,
          storeId: input.storeId,
        },
      });
      if (!existing) {
        throw new NotFoundError("Sesi Stock Opname tidak ditemukan.");
      }
      if (existing.status !== "DRAFT") {
        throw new ConflictError(
          `Sesi Stock Opname ${existing.opnameNumber} berstatus ${existing.status} dan tidak dapat dibatalkan.`,
        );
      }

      await tx.stockOpname.update({
        where: { id: existing.id },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "STOCK_OPNAME_CANCELLED",
          entityType: "STOCK_OPNAME",
          entityId: existing.id,
          metadata: JSON.stringify({
            opnameNumber: existing.opnameNumber,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });
    });

    const cancelled = await this.findById({
      tenantId: input.tenantId,
      storeId: input.storeId,
      opnameId: input.opnameId,
    });
    if (!cancelled) {
      throw new NotFoundError("Sesi Stock Opname tidak ditemukan.");
    }
    return cancelled;
  },

  async finalizeOpnameAtomic(input: {
    tenantId: string;
    storeId: string;
    stockPolicy: string;
    opnameId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
  }): Promise<StockOpnameDTO> {
    await runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          // Kunci row StockOpname agar tidak difinalisasi ganda secara konkuren
          const lockedRows = await tx.$queryRaw<
            Array<{ id: string; status: string; opnameNumber: string }>
          >(
            Prisma.sql`
              SELECT id, status, opnameNumber
              FROM stock_opnames
              WHERE id = ${input.opnameId}
                AND tenantId = ${input.tenantId}
                AND storeId = ${input.storeId}
              FOR UPDATE
            `,
          );

          if (lockedRows.length === 0) {
            throw new NotFoundError("Sesi Stock Opname tidak ditemukan.");
          }
          const locked = lockedRows[0];
          if (locked.status !== "DRAFT") {
            throw new ConflictError(
              `Sesi Stock Opname ${locked.opnameNumber} sudah berstatus ${locked.status}.`,
            );
          }

          const items = await tx.stockOpnameItem.findMany({
            where: {
              opnameId: locked.id,
              tenantId: input.tenantId,
            },
            include: {
              product: {
                select: {
                  id: true,
                  sku: true,
                  name: true,
                  baseUnit: true,
                  isWeighable: true,
                  costPrice: true,
                },
              },
            },
            orderBy: [{ productId: "asc" }],
          });

          if (items.length === 0) {
            throw new AppError(
              "Sesi Stock Opname tidak memiliki item untuk difinalisasi.",
              400,
            );
          }

          let adjustedCount = 0;
          let totalVarianceValue = new Decimal(0);

          for (const item of items) {
            const qtyCheck = validateOpnameCountedQty({
              countedQtyBase: item.countedQtyBase.toString(),
              isWeighable: item.product.isWeighable,
              productName: item.product.name,
            });
            if (!qtyCheck.valid) {
              throw new AppError(
                qtyCheck.message ?? "Kuantitas opname tidak valid.",
                400,
              );
            }

            const existingBalance = await tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: input.storeId,
                  productId: item.productId,
                },
              },
            });

            const currentQty = new Decimal(
              existingBalance?.qtyOnHand.toString() ?? "0",
            );
            const reservedQty = new Decimal(
              existingBalance?.reservedQty.toString() ?? "0",
            );

            if (
              input.stockPolicy === "STRICT_STOCK" &&
              qtyCheck.qty.lt(reservedQty)
            ) {
              throw new AppError(
                `Stok fisik "${item.product.name}" (${qtyCheck.qty.toFixed(3)} ${item.product.baseUnit}) lebih kecil dari stok yang sedang dipesan online (${reservedQty.toFixed(3)} ${item.product.baseUnit}).`,
                400,
                "OPNAME_BELOW_RESERVED",
              );
            }

            const calc = calculateOpnameLineVariance({
              systemQtyBase: currentQty,
              countedQtyBase: qtyCheck.qty,
              unitCost: item.product.costPrice.toString(),
            });

            totalVarianceValue = totalVarianceValue.plus(calc.varianceValue);

            await tx.stockOpnameItem.update({
              where: { id: item.id },
              data: {
                systemQtyBase: calc.systemQtyBase.toFixed(3),
                countedQtyBase: calc.countedQtyBase.toFixed(3),
                varianceQtyBase: calc.varianceQtyBase.toFixed(3),
                unitCostSnapshot: calc.unitCost.toFixed(2),
                varianceValue: calc.varianceValue.toFixed(2),
              },
            });

            if (!calc.varianceQtyBase.isZero()) {
              adjustedCount++;
              const hasShortage = calc.countedQtyBase.isNegative();

              let updatedBalance;
              if (existingBalance) {
                const updated = await tx.stockBalance.updateMany({
                  where: {
                    id: existingBalance.id,
                    version: existingBalance.version,
                  },
                  data: {
                    qtyOnHand: calc.countedQtyBase.toFixed(3),
                    hasShortage,
                    version: { increment: 1 },
                  },
                });
                if (updated.count === 0) {
                  throw new OptimisticLockError(
                    "Saldo stok berubah saat finalisasi Stock Opname.",
                  );
                }
                updatedBalance = await tx.stockBalance.findUniqueOrThrow({
                  where: { id: existingBalance.id },
                });
              } else {
                updatedBalance = await tx.stockBalance.create({
                  data: {
                    tenantId: input.tenantId,
                    storeId: input.storeId,
                    productId: item.productId,
                    qtyOnHand: calc.countedQtyBase.toFixed(3),
                    reservedQty: "0.000",
                    hasShortage,
                    version: 1,
                  },
                });
              }

              await tx.stockMovement.create({
                data: {
                  tenantId: input.tenantId,
                  storeId: input.storeId,
                  productId: item.productId,
                  movementType: calc.varianceQtyBase.gt(0)
                    ? "ADJUSTMENT_IN"
                    : "ADJUSTMENT_OUT",
                  qtyDeltaBase: calc.varianceQtyBase.toFixed(3),
                  qtyBeforeBase: calc.systemQtyBase.toFixed(3),
                  qtyAfterBase: calc.countedQtyBase.toFixed(3),
                  unitCost: calc.unitCost.toFixed(2),
                  referenceType: "OPNAME",
                  referenceId: locked.id,
                  deviceId: input.deviceId,
                  createdByUserId: input.actorUserId,
                  notes: item.notes
                    ? `Stock Opname ${locked.opnameNumber}: ${item.notes}`
                    : `Stock Opname ${locked.opnameNumber}`,
                  occurredAt: now,
                },
              });

              await tx.syncChange.create({
                data: {
                  tenantId: input.tenantId,
                  storeId: input.storeId,
                  entityType: "STOCK_BALANCE",
                  entityId: updatedBalance.id,
                  changeType: "UPSERT",
                  payload: JSON.stringify(updatedBalance),
                  changedAt: now,
                },
              });
            }
          }

          await tx.stockOpname.update({
            where: { id: locked.id },
            data: {
              status: "COMPLETED",
              completedByUserId: input.actorUserId,
              completedAt: now,
            },
          });

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "STOCK_OPNAME_COMPLETED",
              entityType: "STOCK_OPNAME",
              entityId: locked.id,
              metadata: JSON.stringify({
                opnameNumber: locked.opnameNumber,
                itemCount: items.length,
                adjustedCount,
                totalVarianceValue: totalVarianceValue
                  .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
                  .toFixed(2),
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });
        }),
      {
        exhaustedMessage:
          "Terjadi pembaruan stok bersamaan saat finalisasi Stock Opname. Silakan coba sekali lagi.",
      },
    );

    const completed = await this.findById({
      tenantId: input.tenantId,
      storeId: input.storeId,
      opnameId: input.opnameId,
    });
    if (!completed) {
      throw new NotFoundError("Sesi Stock Opname tidak ditemukan.");
    }
    return completed;
  },
};
