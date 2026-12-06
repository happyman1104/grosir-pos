import { randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { calculateMovingAverageCost } from "@/features/inventory/costing";
import { convertToBaseQty } from "@/features/inventory/pricing";
import {
  calculatePurchaseOrderTotals,
  computeBaseUnitCostFromPurchaseUnit,
  resolvePurchaseReceiveStatus,
} from "@/features/procurement/calculations";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, getJakartaDateString, nowUtc } from "@/lib/date";
import { AppError, NotFoundError } from "@/lib/errors";
import { OptimisticLockError, runWithTransactionRetry } from "@/lib/retry";
import type { PurchaseOrderStatus } from "@/types/enums";
import type { PurchaseOrderDTO } from "@/types/procurement";

const PO_INCLUDE = {
  store: { select: { id: true, code: true, name: true } },
  supplier: { select: { id: true, code: true, name: true, phoneWhatsapp: true } },
  createdByUser: { select: { fullName: true } },
  receivedByUser: { select: { fullName: true } },
  items: {
    orderBy: [{ createdAt: "asc" as const }, { productNameSnapshot: "asc" as const }],
  },
} satisfies Prisma.PurchaseOrderInclude;

type PoWithRelations = Prisma.PurchaseOrderGetPayload<{
  include: typeof PO_INCLUDE;
}>;

function serializePurchaseOrder(row: PoWithRelations): PurchaseOrderDTO {
  const items = row.items.map((item) => {
    const ordered = new Decimal(item.orderedQty.toString());
    const received = new Decimal(item.receivedQty.toString());
    const remaining = Decimal.max(new Decimal(0), ordered.minus(received));
    const unitCostBase = computeBaseUnitCostFromPurchaseUnit(
      item.unitCost.toString(),
      item.factorToBaseSnapshot.toString(),
    );

    return {
      id: item.id,
      productId: item.productId,
      productUnitId: item.productUnitId,
      productNameSnapshot: item.productNameSnapshot,
      skuSnapshot: item.skuSnapshot,
      baseUnitSnapshot: item.baseUnitSnapshot,
      unitNameSnapshot: item.unitNameSnapshot,
      factorToBaseSnapshot: item.factorToBaseSnapshot.toFixed(3),
      orderedQty: item.orderedQty.toFixed(3),
      orderedQtyBase: item.orderedQtyBase.toFixed(3),
      receivedQty: item.receivedQty.toFixed(3),
      receivedQtyBase: item.receivedQtyBase.toFixed(3),
      remainingQty: remaining.toFixed(3),
      unitCost: item.unitCost.toFixed(2),
      unitCostBase: unitCostBase.toFixed(2),
      lineTotal: item.lineTotal.toFixed(2),
    };
  });

  return {
    id: row.id,
    poNumber: row.poNumber,
    storeId: row.store.id,
    storeCode: row.store.code,
    storeName: row.store.name,
    supplierId: row.supplier.id,
    supplierCode: row.supplier.code,
    supplierName: row.supplier.name,
    supplierPhone: row.supplier.phoneWhatsapp,
    status: row.status as PurchaseOrderStatus,
    subtotal: row.subtotal.toFixed(2),
    discountTotal: row.discountTotal.toFixed(2),
    taxTotal: row.taxTotal.toFixed(2),
    grandTotal: row.grandTotal.toFixed(2),
    notes: row.notes,
    cancelReason: row.cancelReason,
    orderedAt: row.orderedAt ? row.orderedAt.toISOString() : null,
    orderedAtJakarta: row.orderedAt ? formatJakartaDateTime(row.orderedAt) : null,
    receivedAt: row.receivedAt ? row.receivedAt.toISOString() : null,
    receivedAtJakarta: row.receivedAt
      ? formatJakartaDateTime(row.receivedAt)
      : null,
    createdByName: row.createdByUser.fullName,
    receivedByName: row.receivedByUser?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    createdAtJakarta: formatJakartaDateTime(row.createdAt),
    itemCount: items.length,
    items,
  };
}

function generatePoNumber(storeCode: string): string {
  const datePart = getJakartaDateString().replace(/-/g, "");
  const randPart = randomBytes(2).toString("hex").toUpperCase();
  return `PO-${storeCode}-${datePart}-${randPart}`;
}

export const purchaseRepository = {
  async listByStore(params: {
    tenantId: string;
    storeId: string;
    status?: PurchaseOrderStatus | "ALL";
    supplierId?: string;
    search?: string;
    limit?: number;
  }): Promise<PurchaseOrderDTO[]> {
    const keyword = params.search?.trim();

    const rows = await prisma.purchaseOrder.findMany({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        ...(params.status && params.status !== "ALL"
          ? { status: params.status }
          : {}),
        ...(params.supplierId ? { supplierId: params.supplierId } : {}),
        ...(keyword
          ? {
              OR: [
                { poNumber: { contains: keyword } },
                { notes: { contains: keyword } },
                { supplier: { name: { contains: keyword } } },
                { supplier: { code: { contains: keyword } } },
              ],
            }
          : {}),
      },
      include: PO_INCLUDE,
      orderBy: [{ createdAt: "desc" }],
      take: params.limit ?? 80,
    });

    return rows.map(serializePurchaseOrder);
  },

  async findById(params: {
    tenantId: string;
    storeId: string;
    poId: string;
  }): Promise<PurchaseOrderDTO | null> {
    const row = await prisma.purchaseOrder.findFirst({
      where: {
        id: params.poId,
        tenantId: params.tenantId,
        storeId: params.storeId,
      },
      include: PO_INCLUDE,
    });

    return row ? serializePurchaseOrder(row) : null;
  },

  async createPurchaseOrderAtomic(input: {
    tenantId: string;
    storeId: string;
    storeCode: string;
    supplierId: string;
    submitImmediately: boolean;
    discountTotal: string;
    taxTotal: string;
    notes?: string | null;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
    items: Array<{
      productId: string;
      productUnitId?: string | null;
      orderedQty: string;
      unitCost: string;
    }>;
  }): Promise<PurchaseOrderDTO> {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          const supplier = await tx.supplier.findFirst({
            where: {
              id: input.supplierId,
              tenantId: input.tenantId,
              isActive: true,
            },
            select: { id: true, code: true, name: true },
          });

          if (!supplier) {
            throw new NotFoundError(
              "Pemasok tidak ditemukan atau sudah diarsipkan.",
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

          const preparedItems: Array<{
            productId: string;
            productUnitId: string | null;
            productNameSnapshot: string;
            skuSnapshot: string;
            baseUnitSnapshot: string;
            unitNameSnapshot: string;
            factorToBaseSnapshot: Decimal;
            orderedQty: Decimal;
            orderedQtyBase: Decimal;
            unitCost: Decimal;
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

            const orderedQty = new Decimal(rawItem.orderedQty).toDecimalPlaces(3);
            const unitCost = new Decimal(rawItem.unitCost).toDecimalPlaces(2);
            const orderedQtyBase = convertToBaseQty(
              orderedQty.toFixed(3),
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
              orderedQty,
              orderedQtyBase,
              unitCost,
            });
          }

          const totals = calculatePurchaseOrderTotals({
            items: preparedItems.map((i) => ({
              orderedQty: i.orderedQty,
              factorToBase: i.factorToBaseSnapshot,
              unitCost: i.unitCost,
            })),
            discountTotal: input.discountTotal,
            taxTotal: input.taxTotal,
          });

          const poId = randomUUID();
          const poNumber = generatePoNumber(input.storeCode);
          const initialStatus: PurchaseOrderStatus = input.submitImmediately
            ? "ORDERED"
            : "DRAFT";

          await tx.purchaseOrder.create({
            data: {
              id: poId,
              tenantId: input.tenantId,
              storeId: input.storeId,
              supplierId: supplier.id,
              poNumber,
              status: initialStatus,
              subtotal: totals.subtotal.toFixed(2),
              discountTotal: totals.discountTotal.toFixed(2),
              taxTotal: totals.taxTotal.toFixed(2),
              grandTotal: totals.grandTotal.toFixed(2),
              notes: input.notes?.trim() || null,
              orderedAt: input.submitImmediately ? now : null,
              createdByUserId: input.actorUserId,
              items: {
                create: preparedItems.map((item, idx) => ({
                  tenantId: input.tenantId,
                  productId: item.productId,
                  productUnitId: item.productUnitId,
                  productNameSnapshot: item.productNameSnapshot,
                  skuSnapshot: item.skuSnapshot,
                  baseUnitSnapshot: item.baseUnitSnapshot,
                  unitNameSnapshot: item.unitNameSnapshot,
                  factorToBaseSnapshot: item.factorToBaseSnapshot.toFixed(3),
                  orderedQty: item.orderedQty.toFixed(3),
                  orderedQtyBase: item.orderedQtyBase.toFixed(3),
                  receivedQty: "0.000",
                  receivedQtyBase: "0.000",
                  unitCost: item.unitCost.toFixed(2),
                  lineTotal: totals.lineTotals[idx].toFixed(2),
                })),
              },
            },
          });

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "PURCHASE_ORDER_CREATED",
              entityType: "PURCHASE_ORDER",
              entityId: poId,
              metadata: JSON.stringify({
                poNumber,
                supplierCode: supplier.code,
                status: initialStatus,
                grandTotal: totals.grandTotal.toFixed(2),
                itemCount: preparedItems.length,
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          const created = await tx.purchaseOrder.findUniqueOrThrow({
            where: { id: poId },
            include: PO_INCLUDE,
          });
          return serializePurchaseOrder(created);
        }),
      { maxAttempts: 3 },
    );
  },

  async markOrderedAtomic(input: {
    tenantId: string;
    storeId: string;
    poId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
  }): Promise<PurchaseOrderDTO> {
    return prisma.$transaction(async (tx) => {
      const now = nowUtc();
      const po = await tx.purchaseOrder.findFirst({
        where: {
          id: input.poId,
          tenantId: input.tenantId,
          storeId: input.storeId,
        },
        select: { id: true, poNumber: true, status: true },
      });

      if (!po) {
        throw new NotFoundError("Dokumen Purchase Order (PO) tidak ditemukan.");
      }

      if (po.status !== "DRAFT") {
        throw new AppError(
          `PO ${po.poNumber} sudah berstatus ${po.status} dan tidak dapat dikirim ulang.`,
          400,
        );
      }

      const upd = await tx.purchaseOrder.updateMany({
        where: { id: po.id, status: "DRAFT" },
        data: { status: "ORDERED", orderedAt: now },
      });

      if (upd.count === 0) {
        throw new AppError("Status PO berubah akibat permintaan bersamaan.", 409);
      }

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "PURCHASE_ORDER_SUBMITTED",
          entityType: "PURCHASE_ORDER",
          entityId: po.id,
          metadata: JSON.stringify({ poNumber: po.poNumber }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      const updated = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id: po.id },
        include: PO_INCLUDE,
      });
      return serializePurchaseOrder(updated);
    });
  },

  async receivePurchaseOrderAtomic(input: {
    tenantId: string;
    storeId: string;
    poId: string;
    actorUserId: string;
    deviceId: string | null;
    updateProductCost: boolean;
    notes?: string | null;
    ipAddress?: string | null;
    items: Array<{
      poItemId: string;
      receiveQty: string;
    }>;
  }): Promise<PurchaseOrderDTO> {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const now = nowUtc();

          const po = await tx.purchaseOrder.findFirst({
            where: {
              id: input.poId,
              tenantId: input.tenantId,
              storeId: input.storeId,
            },
            include: PO_INCLUDE,
          });

          if (!po) {
            throw new NotFoundError("Dokumen Purchase Order (PO) tidak ditemukan.");
          }

          if (po.status !== "ORDERED" && po.status !== "PARTIAL_RECEIVED") {
            throw new AppError(
              `PO ${po.poNumber} berstatus ${po.status}. Hanya PO berstatus Dipesan atau Diterima Sebagian yang dapat menerima barang.`,
              400,
            );
          }

          const receiveMap = new Map<string, Decimal>();
          let totalReceivingQty = new Decimal(0);
          for (const raw of input.items) {
            const qty = new Decimal(raw.receiveQty).toDecimalPlaces(3);
            if (qty.lt(0)) {
              throw new AppError("Kuantitas terima tidak boleh negatif.", 400);
            }
            const prev = receiveMap.get(raw.poItemId) ?? new Decimal(0);
            receiveMap.set(raw.poItemId, prev.plus(qty));
            totalReceivingQty = totalReceivingQty.plus(qty);
          }

          if (totalReceivingQty.lte(0)) {
            throw new AppError(
              "Masukkan minimal 1 item dengan kuantitas diterima lebih dari 0.",
              400,
            );
          }

          const statusPairs: Array<{
            orderedQty: Decimal;
            totalReceivedQty: Decimal;
          }> = [];
          const receivedSummaryLog: Array<{
            sku: string;
            receiveQty: string;
            unitName: string;
            newCostPrice: string | null;
          }> = [];

          for (const item of po.items) {
            const orderedQty = new Decimal(item.orderedQty.toString());
            const prevReceivedQty = new Decimal(item.receivedQty.toString());
            const remainingQty = orderedQty.minus(prevReceivedQty);
            const receivingQty = receiveMap.get(item.id) ?? new Decimal(0);

            if (receivingQty.gt(remainingQty)) {
              throw new AppError(
                `Kuantitas diterima untuk ${item.productNameSnapshot} (${receivingQty.toFixed(3)}) melebihi sisa pesanan (${remainingQty.toFixed(3)} ${item.unitNameSnapshot}).`,
                400,
              );
            }

            const nextReceivedQty = prevReceivedQty
              .plus(receivingQty)
              .toDecimalPlaces(3);
            statusPairs.push({
              orderedQty,
              totalReceivedQty: nextReceivedQty,
            });

            if (receivingQty.lte(0)) {
              continue;
            }

            const receivingQtyBase = convertToBaseQty(
              receivingQty.toFixed(3),
              item.factorToBaseSnapshot.toFixed(3),
            );
            const nextReceivedQtyBase = new Decimal(
              item.receivedQtyBase.toString(),
            )
              .plus(receivingQtyBase)
              .toDecimalPlaces(3);

            const unitCostBase = computeBaseUnitCostFromPurchaseUnit(
              item.unitCost.toString(),
              item.factorToBaseSnapshot.toFixed(3),
            );

            // Hitung ulang Moving Average HPP sebelum mutasi StockBalance
            let updatedCostPrice: string | null = null;
            if (input.updateProductCost && unitCostBase.gt(0)) {
              const product = await tx.product.findUnique({
                where: { id: item.productId },
                select: { id: true, costPrice: true },
              });

              if (product) {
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
                const nextCost = calculateMovingAverageCost({
                  currentTotalQtyBase: currentTotalQty,
                  currentCostPrice: product.costPrice.toString(),
                  incomingQtyBase: receivingQtyBase,
                  incomingUnitCostBase: unitCostBase.toFixed(2),
                });
                updatedCostPrice = nextCost.toFixed(2);

                await tx.product.update({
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
                    entityId: product.id,
                    changeType: "UPSERT",
                    payload: JSON.stringify({
                      productId: product.id,
                      costPrice: updatedCostPrice,
                    }),
                    changedAt: now,
                  },
                });
              }
            }

            const existingBalance = await tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: po.storeId,
                  productId: item.productId,
                },
              },
            });

            const qtyBefore = new Decimal(
              existingBalance?.qtyOnHand.toString() ?? "0",
            );
            const qtyAfter = qtyBefore
              .plus(receivingQtyBase)
              .toDecimalPlaces(3);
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
                  "Saldo stok berubah saat penerimaan PO.",
                );
              }
            } else {
              await tx.stockBalance.create({
                data: {
                  tenantId: input.tenantId,
                  storeId: po.storeId,
                  productId: item.productId,
                  qtyOnHand: qtyAfter.toFixed(3),
                  reservedQty: "0.000",
                  hasShortage,
                },
              });
            }

            await tx.purchaseOrderItem.update({
              where: { id: item.id },
              data: {
                receivedQty: nextReceivedQty.toFixed(3),
                receivedQtyBase: nextReceivedQtyBase.toFixed(3),
              },
            });

            await tx.stockMovement.create({
              data: {
                id: randomUUID(),
                tenantId: input.tenantId,
                storeId: po.storeId,
                productId: item.productId,
                movementType: "PURCHASE_IN",
                qtyDeltaBase: receivingQtyBase.toFixed(3),
                qtyBeforeBase: qtyBefore.toFixed(3),
                qtyAfterBase: qtyAfter.toFixed(3),
                unitCost: unitCostBase.toFixed(2),
                referenceType: "PURCHASE",
                referenceId: po.id,
                createdByUserId: input.actorUserId,
                deviceId: input.deviceId,
                notes: `Terima PO ${po.poNumber} dari ${po.supplier.name} (${receivingQty.toFixed(3)} ${item.unitNameSnapshot})`,
                occurredAt: now,
              },
            });

            receivedSummaryLog.push({
              sku: item.skuSnapshot,
              receiveQty: receivingQty.toFixed(3),
              unitName: item.unitNameSnapshot,
              newCostPrice: updatedCostPrice,
            });
          }

          const nextStatus = resolvePurchaseReceiveStatus(statusPairs);
          const mergedNotes = input.notes?.trim()
            ? [po.notes, `Penerimaan: ${input.notes.trim()}`]
                .filter(Boolean)
                .join(" | ")
            : po.notes;

          const statusGuard = await tx.purchaseOrder.updateMany({
            where: {
              id: po.id,
              status: po.status,
            },
            data: {
              status: nextStatus,
              notes: mergedNotes,
              receivedByUserId: input.actorUserId,
              receivedAt: now,
            },
          });

          if (statusGuard.count === 0) {
            throw new OptimisticLockError(
              "Status PO berubah akibat permintaan bersamaan.",
            );
          }

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: po.storeId,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "PURCHASE_ORDER_RECEIVED",
              entityType: "PURCHASE_ORDER",
              entityId: po.id,
              metadata: JSON.stringify({
                poNumber: po.poNumber,
                status: nextStatus,
                items: receivedSummaryLog,
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          const updated = await tx.purchaseOrder.findUniqueOrThrow({
            where: { id: po.id },
            include: PO_INCLUDE,
          });
          return serializePurchaseOrder(updated);
        }),
      { maxAttempts: 3 },
    );
  },

  async cancelPurchaseOrderAtomic(input: {
    tenantId: string;
    storeId: string;
    poId: string;
    actorUserId: string;
    deviceId: string | null;
    reason: string;
    ipAddress?: string | null;
  }): Promise<PurchaseOrderDTO> {
    return prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({
        where: {
          id: input.poId,
          tenantId: input.tenantId,
          storeId: input.storeId,
        },
        select: { id: true, poNumber: true, status: true },
      });

      if (!po) {
        throw new NotFoundError("Dokumen Purchase Order (PO) tidak ditemukan.");
      }

      if (po.status !== "DRAFT" && po.status !== "ORDERED") {
        throw new AppError(
          `PO ${po.poNumber} tidak dapat dibatalkan karena sudah berstatus ${po.status}.`,
          400,
        );
      }

      const upd = await tx.purchaseOrder.updateMany({
        where: { id: po.id, status: po.status },
        data: {
          status: "CANCELLED",
          cancelReason: input.reason.trim(),
        },
      });

      if (upd.count === 0) {
        throw new AppError("Status PO berubah akibat permintaan bersamaan.", 409);
      }

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "PURCHASE_ORDER_CANCELLED",
          entityType: "PURCHASE_ORDER",
          entityId: po.id,
          metadata: JSON.stringify({
            poNumber: po.poNumber,
            reason: input.reason.trim(),
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      const updated = await tx.purchaseOrder.findUniqueOrThrow({
        where: { id: po.id },
        include: PO_INCLUDE,
      });
      return serializePurchaseOrder(updated);
    });
  },
};
