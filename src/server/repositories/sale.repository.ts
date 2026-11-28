import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { calculateCartLine, calculateCartTotals } from "@/features/pos/calculations";
import { prisma } from "@/infrastructure/database/prisma";
import {
  formatJakartaDateTime,
  getJakartaDateSegment,
  getJakartaDayRange,
  nowUtc,
} from "@/lib/date";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import type { PaymentMethod, PaymentStatus, SaleStatus } from "@/types/enums";
import type { SaleDTO, TodaySalesSummaryDTO } from "@/types/pos";

const SALE_INCLUDE = {
  store: {
    select: {
      code: true,
      name: true,
    },
  },
  device: {
    select: {
      deviceCode: true,
      deviceName: true,
    },
  },
  cashierUser: {
    select: {
      fullName: true,
    },
  },
  customer: {
    select: {
      name: true,
    },
  },
  items: {
    orderBy: { createdAt: "asc" as const },
  },
  payments: {
    orderBy: { paidAt: "asc" as const },
  },
} satisfies Prisma.SaleInclude;

type SaleWithRelations = Prisma.SaleGetPayload<{
  include: typeof SALE_INCLUDE;
}>;

function serializeSale(sale: SaleWithRelations): SaleDTO {
  return {
    id: sale.id,
    storeId: sale.storeId,
    storeCode: sale.store.code,
    storeName: sale.store.name,
    deviceId: sale.deviceId,
    deviceCode: sale.device.deviceCode,
    deviceName: sale.device.deviceName,
    cashierUserId: sale.cashierUserId,
    cashierName: sale.cashierUser.fullName,
    customerId: sale.customerId,
    customerName: sale.customer?.name ?? null,
    receiptNumber: sale.receiptNumber,
    status: sale.status as SaleStatus,
    paymentStatus: sale.paymentStatus as PaymentStatus,
    subtotal: sale.subtotal.toFixed(2),
    discountTotal: sale.discountTotal.toFixed(2),
    taxTotal: sale.taxTotal.toFixed(2),
    grandTotal: sale.grandTotal.toFixed(2),
    paidTotal: sale.paidTotal.toFixed(2),
    changeTotal: sale.changeTotal.toFixed(2),
    hasStockShortage: sale.hasStockShortage,
    notes: sale.notes,
    soldAt: sale.soldAt.toISOString(),
    soldAtJakarta: formatJakartaDateTime(sale.soldAt),
    items: sale.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productUnitId: item.productUnitId,
      productNameSnapshot: item.productNameSnapshot,
      skuSnapshot: item.skuSnapshot,
      unitNameSnapshot: item.unitNameSnapshot,
      factorToBaseSnapshot: item.factorToBaseSnapshot.toFixed(3),
      qty: item.qty.toFixed(3),
      qtyBase: item.qtyBase.toFixed(3),
      unitPriceSnapshot: item.unitPriceSnapshot.toFixed(2),
      costPriceSnapshot: item.costPriceSnapshot.toFixed(2),
      discountAmount: item.discountAmount.toFixed(2),
      lineTotal: item.lineTotal.toFixed(2),
    })),
    payments: sale.payments.map((payment) => ({
      id: payment.id,
      paymentMethod: payment.paymentMethod as PaymentMethod,
      amount: payment.amount.toFixed(2),
      referenceNo: payment.referenceNo,
      paidAt: payment.paidAt.toISOString(),
      paidAtJakarta: formatJakartaDateTime(payment.paidAt),
    })),
  };
}

export interface CreateSaleRepoInput {
  tenantId: string;
  storeId: string;
  storeCode: string;
  deviceId: string;
  deviceCode: string;
  cashierUserId: string;
  stockPolicy: string;
  operationId: string;
  customerId?: string | null;
  items: Array<{
    productId: string;
    productUnitId: string;
    qty: string;
    discountAmount: string;
  }>;
  discountTotal: string;
  taxTotal: string;
  payments: Array<{
    paymentMethod: PaymentMethod;
    amount: string;
    referenceNo?: string | null;
  }>;
  notes?: string | null;
  ipAddress?: string | null;
}

export const saleRepository = {
  async createSaleAtomic(
    input: CreateSaleRepoInput,
  ): Promise<{ sale: SaleDTO; isDuplicate: boolean }> {
    const payloadHash = createHash("sha256")
      .update(
        JSON.stringify({
          storeId: input.storeId,
          deviceId: input.deviceId,
          customerId: input.customerId ?? null,
          items: input.items,
          discountTotal: input.discountTotal,
          taxTotal: input.taxTotal,
          payments: input.payments,
          notes: input.notes ?? null,
        }),
      )
      .digest("hex");

    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // 1. Cek idempotensi berdasarkan operationId (mencegah transaksi ganda saat retry / double click)
      const existingReceipt = await tx.syncReceipt.findUnique({
        where: {
          tenantId_operationId: {
            tenantId: input.tenantId,
            operationId: input.operationId,
          },
        },
      });

      if (existingReceipt) {
        const cachedSale = JSON.parse(
          existingReceipt.responseSnapshot,
        ) as SaleDTO;
        return { sale: cachedSale, isDuplicate: true };
      }

      const now = nowUtc();

      // 2. Muat seluruh produk terkait secara otoritatif dari DB
      const productIds = Array.from(
        new Set(input.items.map((item) => item.productId)),
      );
      const products = await tx.product.findMany({
        where: {
          tenantId: input.tenantId,
          id: { in: productIds },
          isActive: true,
        },
        include: {
          units: { where: { isActive: true } },
          priceTiers: {
            where: {
              isActive: true,
              OR: [{ storeId: null }, { storeId: input.storeId }],
            },
          },
        },
      });

      const productMap = new Map(products.map((p) => [p.id, p]));

      // 3. Validasi & hitung snapshot per baris item
      const preparedItems = input.items.map((reqItem) => {
        const product = productMap.get(reqItem.productId);
        if (!product) {
          throw new NotFoundError(
            "Salah satu produk di keranjang tidak ditemukan atau sudah nonaktif.",
          );
        }

        const unit = product.units.find((u) => u.id === reqItem.productUnitId);
        if (!unit) {
          throw new AppError(
            `Satuan tidak valid untuk produk "${product.name}".`,
            400,
            "INVALID_PRODUCT_UNIT",
          );
        }

        const calc = calculateCartLine({
          product: {
            priceTiers: product.priceTiers.map((t) => ({
              id: t.id,
              storeId: t.storeId,
              productId: t.productId,
              productUnitId: t.productUnitId,
              minQty: t.minQty.toFixed(3),
              maxQty: t.maxQty ? t.maxQty.toFixed(3) : null,
              price: t.price.toFixed(2),
              tierLabel: t.tierLabel,
              isActive: t.isActive,
            })),
          },
          unit: {
            id: unit.id,
            sellPrice: unit.sellPrice.toFixed(2),
            factorToBase: unit.factorToBase.toFixed(3),
          },
          qty: reqItem.qty,
          discountAmount: reqItem.discountAmount,
          storeId: input.storeId,
        });

        if (calc.qty.lte(0)) {
          throw new AppError(
            `Kuantitas produk "${product.name}" harus lebih besar dari 0.`,
            400,
          );
        }

        const unitCostSnapshot = new Decimal(product.costPrice.toString())
          .mul(new Decimal(unit.factorToBase.toString()))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

        return {
          productId: product.id,
          productUnitId: unit.id,
          productNameSnapshot: product.name,
          skuSnapshot: product.sku,
          baseUnit: product.baseUnit,
          unitNameSnapshot: unit.unitName,
          factorToBaseSnapshot: unit.factorToBase.toFixed(3),
          qty: calc.qty.toFixed(3),
          qtyBase: calc.qtyBase,
          unitPriceSnapshot: calc.effectiveUnitPrice.toFixed(2),
          costPriceSnapshot: unitCostSnapshot.toFixed(2),
          discountAmount: calc.discountAmount.toFixed(2),
          lineTotal: calc.lineTotal,
        };
      });

      // 4. Hitung total akhir transaksi
      const totals = calculateCartTotals({
        lineTotals: preparedItems.map((i) => i.lineTotal),
        discountTotal: input.discountTotal,
        taxTotal: input.taxTotal,
      });

      // 5. Validasi pembayaran (mendukung split payment Tunai / QRIS / Transfer)
      let paidTotal = new Decimal(0);

      const normalizedPayments = input.payments.map((p) => {
        const amount = new Decimal(p.amount).toDecimalPlaces(
          2,
          Decimal.ROUND_HALF_UP,
        );
        if (amount.lte(0)) {
          throw new AppError("Nominal pembayaran harus lebih dari 0.", 400);
        }
        paidTotal = paidTotal.plus(amount);
        return {
          paymentMethod: p.paymentMethod,
          amount,
          referenceNo: p.referenceNo?.trim() || null,
        };
      });

      paidTotal = paidTotal.toDecimalPlaces(2);

      if (paidTotal.lt(totals.grandTotal)) {
        const kurang = totals.grandTotal.minus(paidTotal).toFixed(0);
        throw new AppError(
          `Jumlah pembayaran kurang Rp ${Number(kurang).toLocaleString("id-ID")} dari total belanja.`,
          400,
          "INSUFFICIENT_PAYMENT",
        );
      }

      const changeTotal = paidTotal.gt(totals.grandTotal)
        ? paidTotal.minus(totals.grandTotal).toDecimalPlaces(2)
        : new Decimal(0);

      const paymentStatus: PaymentStatus = "PAID";

      // 6. Validasi pelanggan jika customerId dipilih
      let customerRecord = null;
      if (input.customerId) {
        customerRecord = await tx.customer.findFirst({
          where: {
            id: input.customerId,
            tenantId: input.tenantId,
            isActive: true,
          },
        });
        if (!customerRecord) {
          throw new NotFoundError("Data pelanggan tidak ditemukan.");
        }
      }

      // 7. Generate nomor struk unik: INV-{STORECODE}-{YYYYMMDD}-{DEVICECODE}-{0001}
      const dateSegment = getJakartaDateSegment(now);
      const receiptPrefix = `INV-${input.storeCode}-${dateSegment}-${input.deviceCode}-`;
      const lastSale = await tx.sale.findFirst({
        where: {
          tenantId: input.tenantId,
          receiptNumber: { startsWith: receiptPrefix },
        },
        orderBy: { receiptNumber: "desc" },
        select: { receiptNumber: true },
      });

      let nextSeq = 1;
      if (lastSale) {
        const suffix = lastSale.receiptNumber.slice(receiptPrefix.length);
        const parsedSeq = Number.parseInt(suffix, 10);
        if (!Number.isNaN(parsedSeq) && parsedSeq >= 1) {
          nextSeq = parsedSeq + 1;
        }
      }
      const receiptNumber = `${receiptPrefix}${String(nextSeq).padStart(4, "0")}`;

      // 8. Kurangi stok secara atomik (akurat meskipun 1 produk muncul di beberapa baris satuan)
      const existingBalances = await tx.stockBalance.findMany({
        where: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          productId: { in: productIds },
        },
      });
      const balanceMap = new Map(
        existingBalances.map((sb) => [
          sb.productId,
          {
            id: sb.id,
            qty: new Decimal(sb.qtyOnHand.toString()),
            exists: true,
          },
        ]),
      );

      let hasStockShortage = false;
      const movementsToCreate: Array<{
        productId: string;
        qtyDeltaBase: string;
        qtyBeforeBase: string;
        qtyAfterBase: string;
        unitCost: string;
        notes: string;
      }> = [];

      for (const item of preparedItems) {
        const state = balanceMap.get(item.productId) ?? {
          id: "",
          qty: new Decimal(0),
          exists: false,
        };

        const qtyBefore = state.qty;
        const qtyAfter = qtyBefore.minus(item.qtyBase).toDecimalPlaces(3);

        if (input.stockPolicy === "STRICT_STOCK" && qtyAfter.isNegative()) {
          throw new AppError(
            `Stok "${item.productNameSnapshot}" tidak mencukupi. Tersedia: ${qtyBefore.toFixed(3)} ${item.baseUnit}, dibutuhkan: ${item.qtyBase.toFixed(3)} ${item.baseUnit}.`,
            400,
            "INSUFFICIENT_STOCK",
          );
        }

        if (qtyAfter.isNegative()) {
          hasStockShortage = true;
        }

        state.qty = qtyAfter;
        balanceMap.set(item.productId, state);

        movementsToCreate.push({
          productId: item.productId,
          qtyDeltaBase: item.qtyBase.negated().toFixed(3),
          qtyBeforeBase: qtyBefore.toFixed(3),
          qtyAfterBase: qtyAfter.toFixed(3),
          unitCost: item.costPriceSnapshot,
          notes: `Penjualan ${receiptNumber} (${item.qty} ${item.unitNameSnapshot})`,
        });
      }

      // 9. Simpan Sale, SaleItems, dan SalePayments
      const createdSale = await tx.sale.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          deviceId: input.deviceId,
          cashierUserId: input.cashierUserId,
          customerId: customerRecord?.id ?? null,
          receiptNumber,
          status: "COMPLETED",
          paymentStatus,
          subtotal: totals.subtotal.toFixed(2),
          discountTotal: totals.discountTotal.toFixed(2),
          taxTotal: totals.taxTotal.toFixed(2),
          grandTotal: totals.grandTotal.toFixed(2),
          paidTotal: paidTotal.toFixed(2),
          changeTotal: changeTotal.toFixed(2),
          hasStockShortage,
          notes: input.notes?.trim() || null,
          soldAt: now,
          syncedAt: now,
          items: {
            create: preparedItems.map((item) => ({
              tenantId: input.tenantId,
              storeId: input.storeId,
              productId: item.productId,
              productUnitId: item.productUnitId,
              productNameSnapshot: item.productNameSnapshot,
              skuSnapshot: item.skuSnapshot,
              unitNameSnapshot: item.unitNameSnapshot,
              factorToBaseSnapshot: item.factorToBaseSnapshot,
              qty: item.qty,
              qtyBase: item.qtyBase.toFixed(3),
              unitPriceSnapshot: item.unitPriceSnapshot,
              costPriceSnapshot: item.costPriceSnapshot,
              discountAmount: item.discountAmount,
              lineTotal: item.lineTotal.toFixed(2),
            })),
          },
          payments: {
            create: normalizedPayments.map((payment) => ({
              tenantId: input.tenantId,
              storeId: input.storeId,
              paymentMethod: payment.paymentMethod,
              amount: payment.amount.toFixed(2),
              referenceNo: payment.referenceNo,
              paidAt: now,
            })),
          },
        },
        include: SALE_INCLUDE,
      });

      // 10. Persist StockBalance & SyncChange per produk
      for (const [productId, state] of balanceMap.entries()) {
        const shortage = state.qty.isNegative();
        const savedBalance = state.exists
          ? await tx.stockBalance.update({
              where: { id: state.id },
              data: {
                qtyOnHand: state.qty.toFixed(3),
                hasShortage: shortage,
                version: { increment: 1 },
              },
            })
          : await tx.stockBalance.create({
              data: {
                tenantId: input.tenantId,
                storeId: input.storeId,
                productId,
                qtyOnHand: state.qty.toFixed(3),
                reservedQty: "0.000",
                hasShortage: shortage,
                version: 1,
              },
            });

        await tx.syncChange.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            entityType: "STOCK_BALANCE",
            entityId: savedBalance.id,
            changeType: "UPSERT",
            payload: JSON.stringify(savedBalance),
            changedAt: now,
          },
        });
      }

      // 11. Persist StockMovement (append-only ledger)
      await tx.stockMovement.createMany({
        data: movementsToCreate.map((m) => ({
          tenantId: input.tenantId,
          storeId: input.storeId,
          productId: m.productId,
          movementType: "SALE",
          qtyDeltaBase: m.qtyDeltaBase,
          qtyBeforeBase: m.qtyBeforeBase,
          qtyAfterBase: m.qtyAfterBase,
          unitCost: m.unitCost,
          referenceType: "SALE",
          referenceId: createdSale.id,
          deviceId: input.deviceId,
          createdByUserId: input.cashierUserId,
          notes: m.notes,
          occurredAt: now,
        })),
      });

      // 12. Perbarui heartbeat perangkat
      await tx.device.update({
        where: { id: input.deviceId },
        data: { lastSeenAt: now },
      });

      const saleDto = serializeSale(createdSale);

      // 14. Simpan SyncReceipt (idempotensi) & AuditLog
      await tx.syncReceipt.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          deviceId: input.deviceId,
          operationId: input.operationId,
          operationType: "SALE_CREATE",
          payloadHash,
          status: hasStockShortage ? "NEEDS_REVIEW" : "PROCESSED",
          responseSnapshot: JSON.stringify(saleDto),
          processedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.cashierUserId,
          deviceId: input.deviceId,
          action: "SALE_CREATED",
          entityType: "SALE",
          entityId: createdSale.id,
          metadata: JSON.stringify({
            receiptNumber,
            grandTotal: saleDto.grandTotal,
            itemCount: saleDto.items.length,
            hasStockShortage,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return { sale: saleDto, isDuplicate: false };
    });
  },

  async voidSaleAtomic(input: {
    tenantId: string;
    storeId: string;
    saleId: string;
    actorUserId: string;
    deviceId: string | null;
    reason: string;
    ipAddress?: string | null;
  }): Promise<SaleDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existing = await tx.sale.findFirst({
        where: {
          id: input.saleId,
          tenantId: input.tenantId,
          storeId: input.storeId,
        },
        include: {
          items: true,
          customer: true,
        },
      });

      if (!existing) {
        throw new NotFoundError("Transaksi penjualan tidak ditemukan.");
      }

      if (existing.status === "VOIDED") {
        throw new ConflictError("Transaksi ini sudah dibatalkan sebelumnya.");
      }

      const now = nowUtc();

      // Kembalikan stok per item
      const productIds = Array.from(
        new Set(existing.items.map((item) => item.productId)),
      );
      const balances = await tx.stockBalance.findMany({
        where: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          productId: { in: productIds },
        },
      });

      const balanceMap = new Map(
        balances.map((b) => [
          b.productId,
          { id: b.id, qty: new Decimal(b.qtyOnHand.toString()), exists: true },
        ]),
      );

      for (const item of existing.items) {
        const state = balanceMap.get(item.productId) ?? {
          id: "",
          qty: new Decimal(0),
          exists: false,
        };
        const qtyBefore = state.qty;
        const restoreQty = new Decimal(item.qtyBase.toString());
        const qtyAfter = qtyBefore.plus(restoreQty).toDecimalPlaces(3);
        state.qty = qtyAfter;
        balanceMap.set(item.productId, state);

        await tx.stockMovement.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            productId: item.productId,
            movementType: "SALE_RETURN",
            qtyDeltaBase: restoreQty.toFixed(3),
            qtyBeforeBase: qtyBefore.toFixed(3),
            qtyAfterBase: qtyAfter.toFixed(3),
            unitCost: item.costPriceSnapshot.toFixed(2),
            referenceType: "SALE",
            referenceId: existing.id,
            deviceId: input.deviceId,
            createdByUserId: input.actorUserId,
            notes: `VOID ${existing.receiptNumber}: ${input.reason}`,
            occurredAt: now,
          },
        });
      }

      for (const [productId, state] of balanceMap.entries()) {
        const shortage = state.qty.isNegative();
        const savedBalance = state.exists
          ? await tx.stockBalance.update({
              where: { id: state.id },
              data: {
                qtyOnHand: state.qty.toFixed(3),
                hasShortage: shortage,
                version: { increment: 1 },
              },
            })
          : await tx.stockBalance.create({
              data: {
                tenantId: input.tenantId,
                storeId: input.storeId,
                productId,
                qtyOnHand: state.qty.toFixed(3),
                reservedQty: "0.000",
                hasShortage: shortage,
                version: 1,
              },
            });

        await tx.syncChange.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            entityType: "STOCK_BALANCE",
            entityId: savedBalance.id,
            changeType: "UPSERT",
            payload: JSON.stringify(savedBalance),
            changedAt: now,
          },
        });
      }

      const voidedNote = existing.notes
        ? `${existing.notes} | [VOID: ${input.reason}]`
        : `[VOID: ${input.reason}]`;

      const updatedSale = await tx.sale.update({
        where: { id: existing.id },
        data: {
          status: "VOIDED",
          notes: voidedNote,
        },
        include: SALE_INCLUDE,
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "SALE_VOIDED",
          entityType: "SALE",
          entityId: existing.id,
          metadata: JSON.stringify({
            receiptNumber: existing.receiptNumber,
            reason: input.reason,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return serializeSale(updatedSale);
    });
  },

  async findById(
    tenantId: string,
    storeId: string,
    saleId: string,
  ): Promise<SaleDTO | null> {
    const sale = await prisma.sale.findFirst({
      where: {
        id: saleId,
        tenantId,
        storeId,
      },
      include: SALE_INCLUDE,
    });

    return sale ? serializeSale(sale) : null;
  },

  async listByStore(params: {
    tenantId: string;
    storeId: string;
    search?: string;
    date?: string;
    limit?: number;
  }): Promise<SaleDTO[]> {
    const keyword = params.search?.trim();
    const dateFilter = params.date ? getJakartaDayRange(params.date) : null;

    const rows = await prisma.sale.findMany({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        ...(dateFilter
          ? {
              soldAt: {
                gte: dateFilter.start,
                lte: dateFilter.end,
              },
            }
          : {}),
        ...(keyword
          ? {
              OR: [
                { receiptNumber: { contains: keyword } },
                { notes: { contains: keyword } },
                { cashierUser: { fullName: { contains: keyword } } },
              ],
            }
          : {}),
      },
      include: SALE_INCLUDE,
      orderBy: [{ soldAt: "desc" }, { createdAt: "desc" }],
      take: params.limit ?? 50,
    });

    return rows.map(serializeSale);
  },

  async getDailySummary(params: {
    tenantId: string;
    storeId: string;
    date?: string;
  }): Promise<TodaySalesSummaryDTO> {
    const { start, end } = getJakartaDayRange(params.date);

    const sales = await prisma.sale.findMany({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        soldAt: {
          gte: start,
          lte: end,
        },
      },
      include: {
        payments: true,
      },
    });

    let completedTransactions = 0;
    let voidedTransactions = 0;
    let grossRevenue = new Decimal(0);
    let cashReceived = new Decimal(0);
    let nonCashReceived = new Decimal(0);
    let shortageSalesCount = 0;

    for (const sale of sales) {
      if (sale.status === "VOIDED") {
        voidedTransactions++;
        continue;
      }

      completedTransactions++;
      grossRevenue = grossRevenue.plus(new Decimal(sale.grandTotal.toString()));

      if (sale.hasStockShortage) {
        shortageSalesCount++;
      }

      const change = new Decimal(sale.changeTotal.toString());
      let remainingChange = change;

      for (const payment of sale.payments) {
        const amt = new Decimal(payment.amount.toString());
        if (payment.paymentMethod === "CASH") {
          const netCash = Decimal.max(new Decimal(0), amt.minus(remainingChange));
          remainingChange = Decimal.max(new Decimal(0), remainingChange.minus(amt));
          cashReceived = cashReceived.plus(netCash);
        } else if (
          payment.paymentMethod === "TRANSFER" ||
          payment.paymentMethod === "QRIS"
        ) {
          nonCashReceived = nonCashReceived.plus(amt);
        }
      }
    }

    return {
      totalTransactions: sales.length,
      completedTransactions,
      voidedTransactions,
      grossRevenue: grossRevenue.toFixed(2),
      cashReceived: cashReceived.toFixed(2),
      nonCashReceived: nonCashReceived.toFixed(2),
      shortageSalesCount,
    };
  },
};
