import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { calculateMovingAverageCost } from "@/features/inventory/costing";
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
    updateProductCost?: boolean;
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
          const reservedQty = new Decimal(
            existingBalance?.reservedQty.toString() ?? "0",
          );
          const qtyAfter = qtyBefore.plus(delta).toDecimalPlaces(3);

          if (
            input.stockPolicy === "STRICT_STOCK" &&
            delta.isNegative() &&
            qtyAfter.minus(reservedQty).isNegative()
          ) {
            const freeQty = Decimal.max(0, qtyBefore.minus(reservedQty));
            throw new AppError(
              `Stok bebas tidak mencukupi. Sisa stok bebas saat ini: ${freeQty.toFixed(3)} ${product.baseUnit}.`,
              400,
              "INSUFFICIENT_STOCK",
            );
          }

          // Hitung HPP baru (Moving Average) sebelum mutasi saldo stok jika PURCHASE_IN + unitCost diisi
          let previousCostPrice: string | null = null;
          let updatedCostPrice: string | null = null;
          const shouldRecalcCost =
            input.movementType === "PURCHASE_IN" &&
            delta.gt(0) &&
            input.unitCost !== null &&
            input.unitCost !== undefined &&
            input.unitCost !== "" &&
            input.updateProductCost !== false;

          if (shouldRecalcCost) {
            const tenantStockAgg = await tx.stockBalance.aggregate({
              where: {
                tenantId: input.tenantId,
                productId: product.id,
                qtyOnHand: { gt: 0 },
              },
              _sum: { qtyOnHand: true },
            });
            const currentTotalQty = new Decimal(
              tenantStockAgg._sum.qtyOnHand?.toString() ?? "0",
            );
            previousCostPrice = product.costPrice.toFixed(2);
            const nextCost = calculateMovingAverageCost({
              currentTotalQtyBase: currentTotalQty,
              currentCostPrice: product.costPrice.toString(),
              incomingQtyBase: delta,
              incomingUnitCostBase: input.unitCost!,
            });
            updatedCostPrice = nextCost.toFixed(2);

            const updatedProduct = await tx.product.update({
              where: { id: product.id },
              data: {
                costPrice: updatedCostPrice,
                version: { increment: 1 },
              },
            });

            await tx.syncChange.create({
              data: {
                tenantId: input.tenantId,
                storeId: null,
                entityType: "PRODUCT",
                entityId: updatedProduct.id,
                changeType: "UPSERT",
                payload: JSON.stringify({
                  productId: updatedProduct.id,
                  costPrice: updatedCostPrice,
                }),
                changedAt: now,
              },
            });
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
                previousCostPrice,
                updatedCostPrice,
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
            previousCostPrice,
            updatedCostPrice,
          };
        }),
      {
        exhaustedMessage:
          "Terjadi pembaruan stok bersamaan oleh pengguna lain. Silakan coba simpan sekali lagi.",
      },
    );
  },

  async transferStockAtomic(input: {
    tenantId: string;
    sourceStoreId: string;
    targetStoreId: string;
    stockPolicy: string;
    productId: string;
    qtyBase: string;
    unitLabel: string;
    inputQty: string;
    actorUserId: string;
    deviceId: string | null;
    notes?: string | null;
    ipAddress?: string | null;
  }) {
    if (input.sourceStoreId === input.targetStoreId) {
      throw new AppError(
        "Cabang tujuan transfer harus berbeda dengan cabang asal.",
        400,
      );
    }

    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          const [sourceStore, targetStore, product] = await Promise.all([
            tx.store.findFirst({
              where: {
                id: input.sourceStoreId,
                tenantId: input.tenantId,
                isActive: true,
              },
            }),
            tx.store.findFirst({
              where: {
                id: input.targetStoreId,
                tenantId: input.tenantId,
                isActive: true,
              },
            }),
            tx.product.findFirst({
              where: {
                id: input.productId,
                tenantId: input.tenantId,
                isActive: true,
              },
            }),
          ]);

          if (!sourceStore) {
            throw new NotFoundError("Cabang asal tidak ditemukan atau nonaktif.");
          }
          if (!targetStore) {
            throw new NotFoundError(
              "Cabang tujuan tidak ditemukan atau nonaktif.",
            );
          }
          if (!product) {
            throw new NotFoundError("Produk tidak ditemukan atau nonaktif.");
          }

          const transferQtyBase = new Decimal(input.qtyBase).toDecimalPlaces(3);
          if (transferQtyBase.lte(0)) {
            throw new AppError(
              "Jumlah transfer stok harus lebih besar dari 0.",
              400,
            );
          }

          const [sourceBalance, targetBalance] = await Promise.all([
            tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: sourceStore.id,
                  productId: product.id,
                },
              },
            }),
            tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: targetStore.id,
                  productId: product.id,
                },
              },
            }),
          ]);

          const srcBefore = new Decimal(
            sourceBalance?.qtyOnHand.toString() ?? "0",
          );
          const srcReserved = new Decimal(
            sourceBalance?.reservedQty.toString() ?? "0",
          );
          const srcAfter = srcBefore.minus(transferQtyBase).toDecimalPlaces(3);
          const srcAvailableBefore = Decimal.max(
            new Decimal(0),
            srcBefore.minus(srcReserved),
          ).toDecimalPlaces(3);

          if (
            input.stockPolicy === "STRICT_STOCK" &&
            srcAfter.minus(srcReserved).isNegative()
          ) {
            throw new AppError(
              srcReserved.gt(0)
                ? `Stok bebas cabang [${sourceStore.code}] tidak mencukupi untuk transfer. Fisik: ${srcBefore.toFixed(3)}, Dipesan online: ${srcReserved.toFixed(3)}, Tersedia bebas: ${srcAvailableBefore.toFixed(3)} ${product.baseUnit}.`
                : `Stok cabang [${sourceStore.code}] tidak mencukupi untuk transfer. Tersedia: ${srcBefore.toFixed(3)} ${product.baseUnit}.`,
              400,
              "INSUFFICIENT_STOCK",
            );
          }

          const dstBefore = new Decimal(
            targetBalance?.qtyOnHand.toString() ?? "0",
          );
          const dstAfter = dstBefore.plus(transferQtyBase).toDecimalPlaces(3);

          const applySourceUpdate = async () => {
            if (sourceBalance) {
              const res = await tx.stockBalance.updateMany({
                where: { id: sourceBalance.id, version: sourceBalance.version },
                data: {
                  qtyOnHand: srcAfter.toFixed(3),
                  hasShortage: srcAfter.isNegative(),
                  version: { increment: 1 },
                },
              });
              if (res.count === 0) {
                throw new OptimisticLockError();
              }
              return tx.stockBalance.findUniqueOrThrow({
                where: { id: sourceBalance.id },
              });
            }
            return tx.stockBalance.create({
              data: {
                tenantId: input.tenantId,
                storeId: sourceStore.id,
                productId: product.id,
                qtyOnHand: srcAfter.toFixed(3),
                reservedQty: "0.000",
                hasShortage: srcAfter.isNegative(),
                version: 1,
              },
            });
          };

          const applyTargetUpdate = async () => {
            if (targetBalance) {
              const res = await tx.stockBalance.updateMany({
                where: { id: targetBalance.id, version: targetBalance.version },
                data: {
                  qtyOnHand: dstAfter.toFixed(3),
                  hasShortage: dstAfter.isNegative(),
                  version: { increment: 1 },
                },
              });
              if (res.count === 0) {
                throw new OptimisticLockError();
              }
              return tx.stockBalance.findUniqueOrThrow({
                where: { id: targetBalance.id },
              });
            }
            return tx.stockBalance.create({
              data: {
                tenantId: input.tenantId,
                storeId: targetStore.id,
                productId: product.id,
                qtyOnHand: dstAfter.toFixed(3),
                reservedQty: "0.000",
                hasShortage: dstAfter.isNegative(),
                version: 1,
              },
            });
          };

          // 1 & 2. Perbarui saldo kedua cabang dalam urutan ID kanonis (cegah deadlock transfer dua arah)
          let savedSrc;
          let savedDst;
          if (sourceStore.id.localeCompare(targetStore.id) <= 0) {
            savedSrc = await applySourceUpdate();
            savedDst = await applyTargetUpdate();
          } else {
            savedDst = await applyTargetUpdate();
            savedSrc = await applySourceUpdate();
          }

          const transferRefId = randomUUID();
          const noteSuffix = input.notes?.trim()
            ? ` - ${input.notes.trim()}`
            : "";
          const unitSummary = `${input.inputQty} ${input.unitLabel}`;

          // 3. Catat 2 StockMovement (TRANSFER_OUT & TRANSFER_IN)
          await tx.stockMovement.createMany({
            data: [
              {
                tenantId: input.tenantId,
                storeId: sourceStore.id,
                productId: product.id,
                movementType: "TRANSFER_OUT",
                qtyDeltaBase: transferQtyBase.negated().toFixed(3),
                qtyBeforeBase: srcBefore.toFixed(3),
                qtyAfterBase: srcAfter.toFixed(3),
                unitCost: product.costPrice.toFixed(2),
                referenceType: "TRANSFER",
                referenceId: transferRefId,
                deviceId: input.deviceId,
                createdByUserId: input.actorUserId,
                notes: `Transfer keluar ke [${targetStore.code}] ${targetStore.name} (${unitSummary})${noteSuffix}`,
                occurredAt: now,
              },
              {
                tenantId: input.tenantId,
                storeId: targetStore.id,
                productId: product.id,
                movementType: "TRANSFER_IN",
                qtyDeltaBase: transferQtyBase.toFixed(3),
                qtyBeforeBase: dstBefore.toFixed(3),
                qtyAfterBase: dstAfter.toFixed(3),
                unitCost: product.costPrice.toFixed(2),
                referenceType: "TRANSFER",
                referenceId: transferRefId,
                deviceId: input.deviceId,
                createdByUserId: input.actorUserId,
                notes: `Transfer masuk dari [${sourceStore.code}] ${sourceStore.name} (${unitSummary})${noteSuffix}`,
                occurredAt: now,
              },
            ],
          });

          // 4. Emit SyncChange untuk kedua cabang
          await tx.syncChange.createMany({
            data: [
              {
                tenantId: input.tenantId,
                storeId: sourceStore.id,
                entityType: "STOCK_BALANCE",
                entityId: savedSrc.id,
                changeType: "UPSERT",
                payload: JSON.stringify(savedSrc),
                changedAt: now,
              },
              {
                tenantId: input.tenantId,
                storeId: targetStore.id,
                entityType: "STOCK_BALANCE",
                entityId: savedDst.id,
                changeType: "UPSERT",
                payload: JSON.stringify(savedDst),
                changedAt: now,
              },
            ],
          });

          // 5. Catat AuditLog
          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: sourceStore.id,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "STOCK_TRANSFERRED",
              entityType: "STOCK_BALANCE",
              entityId: transferRefId,
              metadata: JSON.stringify({
                productId: product.id,
                sku: product.sku,
                productName: product.name,
                sourceStoreCode: sourceStore.code,
                targetStoreCode: targetStore.code,
                qtyBase: transferQtyBase.toFixed(3),
                unitSummary,
                sourceBefore: srcBefore.toFixed(3),
                sourceAfter: srcAfter.toFixed(3),
                targetBefore: dstBefore.toFixed(3),
                targetAfter: dstAfter.toFixed(3),
                notes: input.notes?.trim() || null,
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          return {
            transferId: transferRefId,
            productName: product.name,
            baseUnit: product.baseUnit,
            qtyBase: transferQtyBase.toFixed(3),
            sourceStore: {
              id: sourceStore.id,
              code: sourceStore.code,
              name: sourceStore.name,
              qtyAfter: srcAfter.toFixed(3),
            },
            targetStore: {
              id: targetStore.id,
              code: targetStore.code,
              name: targetStore.name,
              qtyAfter: dstAfter.toFixed(3),
            },
          };
        }),
      {
        exhaustedMessage:
          "Terjadi pembaruan stok bersamaan pada salah satu cabang. Silakan coba transfer ulang.",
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
