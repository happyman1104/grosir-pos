import { randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { convertToBaseQty } from "@/features/inventory/pricing";
import { resolveTransferReceiveStatus } from "@/features/procurement/calculations";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, getJakartaDateString, nowUtc } from "@/lib/date";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { OptimisticLockError, runWithTransactionRetry } from "@/lib/retry";
import type { StockTransferStatus } from "@/types/enums";
import type { StockTransferDTO } from "@/types/procurement";

const TRANSFER_INCLUDE = {
  sourceStore: { select: { id: true, code: true, name: true } },
  targetStore: { select: { id: true, code: true, name: true } },
  dispatchedByUser: { select: { fullName: true } },
  receivedByUser: { select: { fullName: true } },
  items: {
    orderBy: [{ createdAt: "asc" as const }, { productNameSnapshot: "asc" as const }],
  },
} satisfies Prisma.StockTransferInclude;

type TransferWithRelations = Prisma.StockTransferGetPayload<{
  include: typeof TRANSFER_INCLUDE;
}>;

function serializeTransfer(row: TransferWithRelations): StockTransferDTO {
  let totalEstimatedValue = new Decimal(0);
  const items = row.items.map((item) => {
    const est = new Decimal(item.sentQtyBase.toString())
      .mul(new Decimal(item.unitCostSnapshot.toString()))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    totalEstimatedValue = totalEstimatedValue.plus(est);

    return {
      id: item.id,
      productId: item.productId,
      productUnitId: item.productUnitId,
      productNameSnapshot: item.productNameSnapshot,
      skuSnapshot: item.skuSnapshot,
      baseUnitSnapshot: item.baseUnitSnapshot,
      unitNameSnapshot: item.unitNameSnapshot,
      factorToBaseSnapshot: item.factorToBaseSnapshot.toFixed(3),
      sentQty: item.sentQty.toFixed(3),
      sentQtyBase: item.sentQtyBase.toFixed(3),
      receivedQty: item.receivedQty.toFixed(3),
      receivedQtyBase: item.receivedQtyBase.toFixed(3),
      unitCostSnapshot: item.unitCostSnapshot.toFixed(2),
      discrepancyNotes: item.discrepancyNotes,
    };
  });

  return {
    id: row.id,
    transferNumber: row.transferNumber,
    sourceStoreId: row.sourceStore.id,
    sourceStoreCode: row.sourceStore.code,
    sourceStoreName: row.sourceStore.name,
    targetStoreId: row.targetStore.id,
    targetStoreCode: row.targetStore.code,
    targetStoreName: row.targetStore.name,
    status: row.status as StockTransferStatus,
    notes: row.notes,
    cancelReason: row.cancelReason,
    dispatchedByName: row.dispatchedByUser.fullName,
    dispatchedAt: row.dispatchedAt.toISOString(),
    dispatchedAtJakarta: formatJakartaDateTime(row.dispatchedAt),
    receivedByName: row.receivedByUser?.fullName ?? null,
    receivedAt: row.receivedAt ? row.receivedAt.toISOString() : null,
    receivedAtJakarta: row.receivedAt
      ? formatJakartaDateTime(row.receivedAt)
      : null,
    itemCount: items.length,
    totalEstimatedValue: totalEstimatedValue.toFixed(2),
    items,
  };
}

function generateTransferNumber(sourceStoreCode: string): string {
  const datePart = getJakartaDateString().replace(/-/g, "");
  const randPart = randomBytes(2).toString("hex").toUpperCase();
  return `TRF-${sourceStoreCode}-${datePart}-${randPart}`;
}

export const transferRepository = {
  async listByStore(params: {
    tenantId: string;
    storeId: string;
    direction?: "ALL" | "OUTGOING" | "INCOMING";
    status?: StockTransferStatus | "ALL";
    search?: string;
    limit?: number;
  }): Promise<StockTransferDTO[]> {
    const direction = params.direction ?? "ALL";
    const keyword = params.search?.trim();

    const directionFilter: Prisma.StockTransferWhereInput =
      direction === "OUTGOING"
        ? { sourceStoreId: params.storeId }
        : direction === "INCOMING"
          ? { targetStoreId: params.storeId }
          : {
              OR: [
                { sourceStoreId: params.storeId },
                { targetStoreId: params.storeId },
              ],
            };

    const rows = await prisma.stockTransfer.findMany({
      where: {
        tenantId: params.tenantId,
        AND: [
          directionFilter,
          ...(params.status && params.status !== "ALL"
            ? [{ status: params.status }]
            : []),
          ...(keyword
            ? [
                {
                  OR: [
                    { transferNumber: { contains: keyword } },
                    { notes: { contains: keyword } },
                    { sourceStore: { name: { contains: keyword } } },
                    { targetStore: { name: { contains: keyword } } },
                  ],
                },
              ]
            : []),
        ],
      },
      include: TRANSFER_INCLUDE,
      orderBy: [{ dispatchedAt: "desc" }],
      take: params.limit ?? 80,
    });

    return rows.map(serializeTransfer);
  },

  async findByIdForStore(params: {
    tenantId: string;
    storeId: string;
    transferId: string;
    isManager: boolean;
  }): Promise<StockTransferDTO | null> {
    const row = await prisma.stockTransfer.findFirst({
      where: {
        id: params.transferId,
        tenantId: params.tenantId,
        ...(params.isManager
          ? {}
          : {
              OR: [
                { sourceStoreId: params.storeId },
                { targetStoreId: params.storeId },
              ],
            }),
      },
      include: TRANSFER_INCLUDE,
    });

    return row ? serializeTransfer(row) : null;
  },

  async dispatchTransferAtomic(input: {
    tenantId: string;
    sourceStoreId: string;
    targetStoreId: string;
    stockPolicy: string;
    actorUserId: string;
    deviceId: string | null;
    notes?: string | null;
    ipAddress?: string | null;
    items: Array<{
      productId: string;
      productUnitId?: string | null;
      qty: string;
    }>;
  }): Promise<StockTransferDTO> {
    if (input.sourceStoreId === input.targetStoreId) {
      throw new AppError(
        "Cabang asal dan cabang tujuan tidak boleh sama.",
        400,
      );
    }

    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          const [sourceStore, targetStore] = await Promise.all([
            tx.store.findFirst({
              where: {
                id: input.sourceStoreId,
                tenantId: input.tenantId,
                isActive: true,
              },
              select: { id: true, code: true, name: true },
            }),
            tx.store.findFirst({
              where: {
                id: input.targetStoreId,
                tenantId: input.tenantId,
                isActive: true,
              },
              select: { id: true, code: true, name: true },
            }),
          ]);

          if (!sourceStore) {
            throw new NotFoundError("Cabang asal tidak ditemukan atau tidak aktif.");
          }
          if (!targetStore) {
            throw new NotFoundError(
              "Cabang tujuan tidak ditemukan atau tidak aktif.",
            );
          }

          const productIds = Array.from(
            new Set(input.items.map((i) => i.productId)),
          );
          const products = await tx.product.findMany({
            where: {
              tenantId: input.tenantId,
              id: { in: productIds },
              isActive: true,
            },
            include: {
              units: { where: { isActive: true } },
            },
          });
          const productMap = new Map(products.map((p) => [p.id, p]));

          const transferNumber = generateTransferNumber(sourceStore.code);
          const transferId = randomUUID();

          const preparedItems: Array<{
            productId: string;
            productUnitId: string | null;
            productNameSnapshot: string;
            skuSnapshot: string;
            baseUnitSnapshot: string;
            unitNameSnapshot: string;
            factorToBaseSnapshot: Decimal;
            sentQty: Decimal;
            sentQtyBase: Decimal;
            unitCostSnapshot: Decimal;
          }> = [];

          for (const rawItem of input.items) {
            const product = productMap.get(rawItem.productId);
            if (!product) {
              throw new NotFoundError(
                "Salah satu produk tidak ditemukan atau sudah diarsipkan.",
              );
            }

            let factorToBase = new Decimal(1);
            let unitName = product.baseUnit;
            let resolvedUnitId: string | null = null;

            if (rawItem.productUnitId) {
              const foundUnit = product.units.find(
                (u) => u.id === rawItem.productUnitId,
              );
              if (!foundUnit) {
                throw new AppError(
                  `Satuan tidak valid untuk produk ${product.name}.`,
                  400,
                );
              }
              factorToBase = new Decimal(foundUnit.factorToBase.toString());
              unitName = foundUnit.unitName;
              resolvedUnitId = foundUnit.id;
            }

            const sentQty = new Decimal(rawItem.qty).toDecimalPlaces(3);
            if (sentQty.lte(0)) {
              throw new AppError("Kuantitas kirim harus lebih besar dari 0.", 400);
            }
            const sentQtyBase = convertToBaseQty(
              sentQty.toFixed(3),
              factorToBase.toFixed(3),
            );

            preparedItems.push({
              productId: product.id,
              productUnitId: resolvedUnitId,
              productNameSnapshot: product.name,
              skuSnapshot: product.sku,
              baseUnitSnapshot: product.baseUnit,
              unitNameSnapshot: unitName,
              factorToBaseSnapshot: factorToBase,
              sentQty,
              sentQtyBase,
              unitCostSnapshot: new Decimal(product.costPrice.toString()),
            });
          }

          await tx.stockTransfer.create({
            data: {
              id: transferId,
              tenantId: input.tenantId,
              transferNumber,
              sourceStoreId: sourceStore.id,
              targetStoreId: targetStore.id,
              status: "IN_TRANSIT",
              notes: input.notes?.trim() || null,
              dispatchedByUserId: input.actorUserId,
              dispatchedAt: now,
              items: {
                create: preparedItems.map((item) => ({
                  tenantId: input.tenantId,
                  productId: item.productId,
                  productUnitId: item.productUnitId,
                  productNameSnapshot: item.productNameSnapshot,
                  skuSnapshot: item.skuSnapshot,
                  baseUnitSnapshot: item.baseUnitSnapshot,
                  unitNameSnapshot: item.unitNameSnapshot,
                  factorToBaseSnapshot: item.factorToBaseSnapshot.toFixed(3),
                  sentQty: item.sentQty.toFixed(3),
                  sentQtyBase: item.sentQtyBase.toFixed(3),
                  receivedQty: "0.000",
                  receivedQtyBase: "0.000",
                  unitCostSnapshot: item.unitCostSnapshot.toFixed(2),
                })),
              },
            },
          });

          // Potong stok cabang asal secara atomik dengan optimistic lock
          for (const item of preparedItems) {
            const existingBalance = await tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: sourceStore.id,
                  productId: item.productId,
                },
              },
            });

            const qtyBefore = new Decimal(
              existingBalance?.qtyOnHand.toString() ?? "0",
            );
            const reservedQty = new Decimal(
              existingBalance?.reservedQty.toString() ?? "0",
            );
            const qtyAfter = qtyBefore
              .minus(item.sentQtyBase)
              .toDecimalPlaces(3);

            if (
              input.stockPolicy === "STRICT_STOCK" &&
              qtyAfter.minus(reservedQty).isNegative()
            ) {
              const freeQty = Decimal.max(0, qtyBefore.minus(reservedQty));
              throw new AppError(
                `Stok bebas ${item.productNameSnapshot} tidak mencukupi. Tersedia: ${freeQty.toFixed(3)} ${item.baseUnitSnapshot}.`,
                400,
                "INSUFFICIENT_STOCK",
              );
            }

            const hasShortage = qtyAfter.isNegative();

            if (existingBalance) {
              const upd = await tx.stockBalance.updateMany({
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
              if (upd.count === 0) {
                throw new OptimisticLockError(
                  "Saldo stok cabang asal berubah saat pengiriman.",
                );
              }
            } else {
              await tx.stockBalance.create({
                data: {
                  tenantId: input.tenantId,
                  storeId: sourceStore.id,
                  productId: item.productId,
                  qtyOnHand: qtyAfter.toFixed(3),
                  reservedQty: "0.000",
                  hasShortage,
                },
              });
            }

            await tx.stockMovement.create({
              data: {
                id: randomUUID(),
                tenantId: input.tenantId,
                storeId: sourceStore.id,
                productId: item.productId,
                movementType: "TRANSFER_OUT",
                qtyDeltaBase: item.sentQtyBase.negated().toFixed(3),
                qtyBeforeBase: qtyBefore.toFixed(3),
                qtyAfterBase: qtyAfter.toFixed(3),
                unitCost: item.unitCostSnapshot.toFixed(2),
                referenceType: "TRANSFER",
                referenceId: transferId,
                createdByUserId: input.actorUserId,
                deviceId: input.deviceId,
                notes: `Kirim ke [${targetStore.code}] ${targetStore.name} (${transferNumber})`,
                occurredAt: now,
              },
            });
          }

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: sourceStore.id,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "STOCK_TRANSFER_DISPATCHED",
              entityType: "STOCK_TRANSFER",
              entityId: transferId,
              metadata: JSON.stringify({
                transferNumber,
                sourceStoreCode: sourceStore.code,
                targetStoreCode: targetStore.code,
                itemCount: preparedItems.length,
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          const created = await tx.stockTransfer.findUniqueOrThrow({
            where: { id: transferId },
            include: TRANSFER_INCLUDE,
          });
          return serializeTransfer(created);
        }),
      { maxAttempts: 3 },
    );
  },

  async receiveTransferAtomic(input: {
    tenantId: string;
    storeId: string;
    transferId: string;
    actorUserId: string;
    deviceId: string | null;
    notes?: string | null;
    ipAddress?: string | null;
    items: Array<{
      transferItemId: string;
      receivedQty: string;
      discrepancyNotes?: string | null;
    }>;
  }): Promise<StockTransferDTO> {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          const transfer = await tx.stockTransfer.findFirst({
            where: {
              id: input.transferId,
              tenantId: input.tenantId,
            },
            include: TRANSFER_INCLUDE,
          });

          if (!transfer) {
            throw new NotFoundError("Dokumen transfer stok tidak ditemukan.");
          }

          if (transfer.targetStoreId !== input.storeId) {
            throw new ForbiddenError(
              `Penerimaan barang hanya dapat dikonfirmasi oleh cabang tujuan ([${transfer.targetStore.code}] ${transfer.targetStore.name}).`,
            );
          }

          if (transfer.status !== "IN_TRANSIT") {
            throw new AppError(
              `Dokumen transfer ${transfer.transferNumber} sudah berstatus ${transfer.status} dan tidak dapat diterima lagi.`,
              400,
            );
          }

          const inputMap = new Map(
            input.items.map((i) => [i.transferItemId, i]),
          );
          if (inputMap.size !== transfer.items.length) {
            throw new AppError(
              "Semua baris item pada surat jalan wajib dikonfirmasi kuantitas terimanya.",
              400,
            );
          }

          const statusPairs: Array<{ sentQty: Decimal; receivedQty: Decimal }> =
            [];

          for (const item of transfer.items) {
            const receivedInput = inputMap.get(item.id);
            if (!receivedInput) {
              throw new AppError(
                `Konfirmasi qty untuk produk ${item.productNameSnapshot} tidak ditemukan.`,
                400,
              );
            }

            const sentQty = new Decimal(item.sentQty.toString());
            const receivedQty = new Decimal(
              receivedInput.receivedQty,
            ).toDecimalPlaces(3);
            if (receivedQty.lt(0) || receivedQty.gt(sentQty)) {
              throw new AppError(
                `Kuantitas diterima untuk ${item.productNameSnapshot} harus antara 0 hingga ${sentQty.toFixed(3)} ${item.unitNameSnapshot}.`,
                400,
              );
            }

            const receivedQtyBase = convertToBaseQty(
              receivedQty.toFixed(3),
              item.factorToBaseSnapshot.toFixed(3),
            );
            const hasDiff = receivedQty.lt(sentQty);
            const cleanNotes = receivedInput.discrepancyNotes?.trim() || null;

            await tx.stockTransferItem.update({
              where: { id: item.id },
              data: {
                receivedQty: receivedQty.toFixed(3),
                receivedQtyBase: receivedQtyBase.toFixed(3),
                discrepancyNotes:
                  cleanNotes ??
                  (hasDiff ? "Selisih kurang/rusak saat penerimaan" : null),
              },
            });

            statusPairs.push({ sentQty, receivedQty });

            if (receivedQtyBase.gt(0)) {
              const targetBalance = await tx.stockBalance.findUnique({
                where: {
                  storeId_productId: {
                    storeId: transfer.targetStoreId,
                    productId: item.productId,
                  },
                },
              });

              const qtyBefore = new Decimal(
                targetBalance?.qtyOnHand.toString() ?? "0",
              );
              const qtyAfter = qtyBefore
                .plus(receivedQtyBase)
                .toDecimalPlaces(3);
              const hasShortage = qtyAfter.isNegative();

              if (targetBalance) {
                const upd = await tx.stockBalance.updateMany({
                  where: {
                    id: targetBalance.id,
                    version: targetBalance.version,
                  },
                  data: {
                    qtyOnHand: qtyAfter.toFixed(3),
                    hasShortage,
                    version: { increment: 1 },
                  },
                });
                if (upd.count === 0) {
                  throw new OptimisticLockError(
                    "Saldo stok cabang tujuan berubah saat penerimaan.",
                  );
                }
              } else {
                await tx.stockBalance.create({
                  data: {
                    tenantId: input.tenantId,
                    storeId: transfer.targetStoreId,
                    productId: item.productId,
                    qtyOnHand: qtyAfter.toFixed(3),
                    reservedQty: "0.000",
                    hasShortage,
                  },
                });
              }

              await tx.stockMovement.create({
                data: {
                  id: randomUUID(),
                  tenantId: input.tenantId,
                  storeId: transfer.targetStoreId,
                  productId: item.productId,
                  movementType: "TRANSFER_IN",
                  qtyDeltaBase: receivedQtyBase.toFixed(3),
                  qtyBeforeBase: qtyBefore.toFixed(3),
                  qtyAfterBase: qtyAfter.toFixed(3),
                  unitCost: item.unitCostSnapshot.toFixed(2),
                  referenceType: "TRANSFER",
                  referenceId: transfer.id,
                  createdByUserId: input.actorUserId,
                  deviceId: input.deviceId,
                  notes: `Terima dari [${transfer.sourceStore.code}] ${transfer.sourceStore.name} (${transfer.transferNumber})`,
                  occurredAt: now,
                },
              });
            }
          }

          const finalStatus = resolveTransferReceiveStatus(statusPairs);
          const mergedNotes = input.notes?.trim()
            ? [transfer.notes, `Catatan Terima: ${input.notes.trim()}`]
                .filter(Boolean)
                .join(" | ")
            : transfer.notes;

          const statusGuard = await tx.stockTransfer.updateMany({
            where: {
              id: transfer.id,
              status: "IN_TRANSIT",
            },
            data: {
              status: finalStatus,
              notes: mergedNotes,
              receivedByUserId: input.actorUserId,
              receivedAt: now,
            },
          });

          if (statusGuard.count === 0) {
            throw new OptimisticLockError(
              "Status transfer berubah akibat permintaan bersamaan.",
            );
          }

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: transfer.targetStoreId,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "STOCK_TRANSFER_RECEIVED",
              entityType: "STOCK_TRANSFER",
              entityId: transfer.id,
              metadata: JSON.stringify({
                transferNumber: transfer.transferNumber,
                status: finalStatus,
                sourceStoreCode: transfer.sourceStore.code,
                targetStoreCode: transfer.targetStore.code,
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          const updated = await tx.stockTransfer.findUniqueOrThrow({
            where: { id: transfer.id },
            include: TRANSFER_INCLUDE,
          });
          return serializeTransfer(updated);
        }),
      { maxAttempts: 3 },
    );
  },

  async cancelTransferAtomic(input: {
    tenantId: string;
    storeId: string;
    transferId: string;
    isManager: boolean;
    actorUserId: string;
    deviceId: string | null;
    reason: string;
    ipAddress?: string | null;
  }): Promise<StockTransferDTO> {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          const transfer = await tx.stockTransfer.findFirst({
            where: {
              id: input.transferId,
              tenantId: input.tenantId,
            },
            include: TRANSFER_INCLUDE,
          });

          if (!transfer) {
            throw new NotFoundError("Dokumen transfer stok tidak ditemukan.");
          }

          if (!input.isManager && transfer.sourceStoreId !== input.storeId) {
            throw new ForbiddenError(
              "Hanya OWNER, ADMIN, atau cabang pengirim yang dapat membatalkan transfer dalam perjalanan.",
            );
          }

          if (transfer.status !== "IN_TRANSIT") {
            throw new AppError(
              `Hanya transfer berstatus IN_TRANSIT yang dapat dibatalkan (status saat ini: ${transfer.status}).`,
              400,
            );
          }

          const statusGuard = await tx.stockTransfer.updateMany({
            where: {
              id: transfer.id,
              status: "IN_TRANSIT",
            },
            data: {
              status: "CANCELLED",
              cancelReason: input.reason.trim(),
            },
          });

          if (statusGuard.count === 0) {
            throw new OptimisticLockError(
              "Status transfer berubah akibat permintaan bersamaan.",
            );
          }

          // Kembalikan stok ke cabang asal secara atomik
          for (const item of transfer.items) {
            const returnBase = new Decimal(item.sentQtyBase.toString());
            const sourceBalance = await tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: transfer.sourceStoreId,
                  productId: item.productId,
                },
              },
            });

            const qtyBefore = new Decimal(
              sourceBalance?.qtyOnHand.toString() ?? "0",
            );
            const qtyAfter = qtyBefore.plus(returnBase).toDecimalPlaces(3);
            const hasShortage = qtyAfter.isNegative();

            if (sourceBalance) {
              const upd = await tx.stockBalance.updateMany({
                where: {
                  id: sourceBalance.id,
                  version: sourceBalance.version,
                },
                data: {
                  qtyOnHand: qtyAfter.toFixed(3),
                  hasShortage,
                  version: { increment: 1 },
                },
              });
              if (upd.count === 0) {
                throw new OptimisticLockError(
                  "Saldo stok cabang asal berubah saat pembatalan transfer.",
                );
              }
            } else {
              await tx.stockBalance.create({
                data: {
                  tenantId: input.tenantId,
                  storeId: transfer.sourceStoreId,
                  productId: item.productId,
                  qtyOnHand: qtyAfter.toFixed(3),
                  reservedQty: "0.000",
                  hasShortage,
                },
              });
            }

            await tx.stockMovement.create({
              data: {
                id: randomUUID(),
                tenantId: input.tenantId,
                storeId: transfer.sourceStoreId,
                productId: item.productId,
                movementType: "ADJUSTMENT_IN",
                qtyDeltaBase: returnBase.toFixed(3),
                qtyBeforeBase: qtyBefore.toFixed(3),
                qtyAfterBase: qtyAfter.toFixed(3),
                unitCost: item.unitCostSnapshot.toFixed(2),
                referenceType: "TRANSFER",
                referenceId: transfer.id,
                createdByUserId: input.actorUserId,
                deviceId: input.deviceId,
                notes: `Pembatalan transfer ${transfer.transferNumber}: ${input.reason.trim()}`,
                occurredAt: now,
              },
            });
          }

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: transfer.sourceStoreId,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "STOCK_TRANSFER_CANCELLED",
              entityType: "STOCK_TRANSFER",
              entityId: transfer.id,
              metadata: JSON.stringify({
                transferNumber: transfer.transferNumber,
                reason: input.reason.trim(),
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          const updated = await tx.stockTransfer.findUniqueOrThrow({
            where: { id: transfer.id },
            include: TRANSFER_INCLUDE,
          });
          return serializeTransfer(updated);
        }),
      { maxAttempts: 3 },
    );
  },
};
