import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, nowUtc } from "@/lib/date";
import { AppError, NotFoundError } from "@/lib/errors";
import { OptimisticLockError, runWithTransactionRetry } from "@/lib/retry";
import type { StockMovementType } from "@/types/enums";
import type { StockMovementDTO } from "@/types/inventory";

export const inventoryRepository = {
  async adjustStockAtomic(input: {
    tenantId: string;
    storeId: string;
    stockPolicy: string;
    productId: string;
    qtyDeltaBase: string;
    movementType: StockMovementType;
    unitCost?: string | null;
    referenceType: string;
    referenceId?: string | null;
    actorUserId: string;
    deviceId: string | null;
    notes?: string | null;
    ipAddress?: string | null;
  }) {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          const product = await tx.product.findFirst({
            where: {
              id: input.productId,
              tenantId: input.tenantId,
            },
          });

          if (!product) {
            throw new NotFoundError("Produk tidak ditemukan pada tenant ini.");
          }

          const delta = new Decimal(input.qtyDeltaBase).toDecimalPlaces(3);
          if (delta.isZero()) {
            throw new AppError("Jumlah mutasi stok tidak boleh nol.", 400);
          }

          const existingBalance = await tx.stockBalance.findUnique({
            where: {
              storeId_productId: {
                storeId: input.storeId,
                productId: input.productId,
              },
            },
          });

          const qtyBefore = new Decimal(
            existingBalance?.qtyOnHand.toString() ?? "0",
          );
          const qtyAfter = qtyBefore.plus(delta).toDecimalPlaces(3);

          if (input.stockPolicy === "STRICT_STOCK" && qtyAfter.isNegative()) {
            throw new AppError(
              `Stok tidak mencukupi. Sisa stok saat ini: ${qtyBefore.toFixed(3)} ${product.baseUnit}.`,
              400,
              "INSUFFICIENT_STOCK",
            );
          }

          const hasShortage = qtyAfter.isNegative();

          let updatedBalance;
          if (existingBalance) {
            const updateResult = await tx.stockBalance.updateMany({
              where: {
                id: existingBalance.id,
                version: existingBalance.version,
              },
              data: {
                qtyOnHand: qtyAfter.toFixed(3),
                hasShortage,
                version: { increment: 1 },
              },
            });

            if (updateResult.count === 0) {
              throw new OptimisticLockError(
                "Saldo stok berubah akibat transaksi bersamaan.",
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
                productId: input.productId,
                qtyOnHand: qtyAfter.toFixed(3),
                reservedQty: "0.000",
                hasShortage,
                version: 1,
              },
            });
          }

          const movement = await tx.stockMovement.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              productId: input.productId,
              movementType: input.movementType,
              qtyDeltaBase: delta.toFixed(3),
              qtyBeforeBase: qtyBefore.toFixed(3),
              qtyAfterBase: qtyAfter.toFixed(3),
              unitCost: input.unitCost
                ? new Decimal(input.unitCost).toFixed(2)
                : null,
              referenceType: input.referenceType,
              referenceId: input.referenceId ?? null,
              deviceId: input.deviceId,
              createdByUserId: input.actorUserId,
              notes: input.notes?.trim() || null,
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

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "STOCK_ADJUSTED",
              entityType: "STOCK_BALANCE",
              entityId: updatedBalance.id,
              metadata: JSON.stringify({
                productId: product.id,
                sku: product.sku,
                movementType: input.movementType,
                qtyBefore: qtyBefore.toFixed(3),
                qtyDelta: delta.toFixed(3),
                qtyAfter: qtyAfter.toFixed(3),
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          return {
            balance: {
              id: updatedBalance.id,
              storeId: updatedBalance.storeId,
              productId: updatedBalance.productId,
              qtyOnHand: updatedBalance.qtyOnHand.toFixed(3),
              reservedQty: updatedBalance.reservedQty.toFixed(3),
              hasShortage: updatedBalance.hasShortage,
              version: updatedBalance.version,
              updatedAt: updatedBalance.updatedAt.toISOString(),
            },
            movementId: movement.id,
          };
        }),
      {
        exhaustedMessage:
          "Terjadi pembaruan stok bersamaan oleh pengguna lain. Silakan coba simpan sekali lagi.",
      },
    );
  },

  async listMovements(params: {
    tenantId: string;
    storeId: string;
    productId?: string;
    limit?: number;
  }): Promise<StockMovementDTO[]> {
    const rows = await prisma.stockMovement.findMany({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        ...(params.productId ? { productId: params.productId } : {}),
      },
      include: {
        product: {
          select: {
            name: true,
            sku: true,
            baseUnit: true,
          },
        },
        createdByUser: {
          select: {
            fullName: true,
          },
        },
        device: {
          select: {
            deviceCode: true,
          },
        },
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: params.limit ?? 50,
    });

    return rows.map((row) => ({
      id: row.id,
      storeId: row.storeId,
      productId: row.productId,
      productName: row.product.name,
      productSku: row.product.sku,
      baseUnit: row.product.baseUnit,
      movementType: row.movementType as StockMovementType,
      qtyDeltaBase: row.qtyDeltaBase.toFixed(3),
      qtyBeforeBase: row.qtyBeforeBase ? row.qtyBeforeBase.toFixed(3) : null,
      qtyAfterBase: row.qtyAfterBase ? row.qtyAfterBase.toFixed(3) : null,
      unitCost: row.unitCost ? row.unitCost.toFixed(2) : null,
      referenceType: row.referenceType,
      referenceId: row.referenceId,
      notes: row.notes,
      actorName: row.createdByUser?.fullName ?? null,
      deviceCode: row.device?.deviceCode ?? null,
      occurredAt: row.occurredAt.toISOString(),
      occurredAtJakarta: formatJakartaDateTime(row.occurredAt),
    }));
  },
};
