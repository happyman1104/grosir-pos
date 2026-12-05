import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import {
  calculateCashDifference,
  calculateShiftReconciliation,
} from "@/features/shifts/calculations";
import { prisma } from "@/infrastructure/database/prisma";
import {
  formatJakartaDateTime,
  getJakartaDateSegment,
  nowUtc,
} from "@/lib/date";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { runWithTransactionRetry } from "@/lib/retry";
import type {
  CashierShiftDTO,
  ShiftCashMovementType,
  ShiftStatus,
} from "@/types/shift";

const SHIFT_INCLUDE = {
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
  openedByUser: {
    select: {
      fullName: true,
    },
  },
  closedByUser: {
    select: {
      fullName: true,
    },
  },
  cashMovements: {
    include: {
      actorUser: {
        select: {
          fullName: true,
        },
      },
    },
    orderBy: { occurredAt: "desc" as const },
  },
  sales: {
    select: {
      status: true,
      grandTotal: true,
      changeTotal: true,
      payments: {
        select: {
          paymentMethod: true,
          amount: true,
        },
      },
    },
  },
  saleReturns: {
    select: {
      refundMethod: true,
      refundTotal: true,
    },
  },
} satisfies Prisma.CashierShiftInclude;

type ShiftWithRelations = Prisma.CashierShiftGetPayload<{
  include: typeof SHIFT_INCLUDE;
}>;

function serializeShift(shift: ShiftWithRelations): CashierShiftDTO {
  const calc = calculateShiftReconciliation({
    openingCash: shift.openingCash.toString(),
    sales: shift.sales.map((s) => ({
      status: s.status,
      grandTotal: s.grandTotal.toString(),
      changeTotal: s.changeTotal.toString(),
      payments: s.payments.map((p) => ({
        paymentMethod: p.paymentMethod,
        amount: p.amount.toString(),
      })),
    })),
    returns: shift.saleReturns.map((r) => ({
      refundMethod: r.refundMethod,
      refundTotal: r.refundTotal.toString(),
    })),
    movements: shift.cashMovements.map((m) => ({
      movementType: m.movementType,
      amount: m.amount.toString(),
    })),
  });

  const isClosed = shift.status === "CLOSED";
  const expectedCash =
    isClosed && shift.expectedCash !== null
      ? shift.expectedCash.toFixed(2)
      : calc.expectedCash.toFixed(2);

  return {
    id: shift.id,
    storeId: shift.storeId,
    storeCode: shift.store.code,
    storeName: shift.store.name,
    deviceId: shift.deviceId,
    deviceCode: shift.device?.deviceCode ?? null,
    deviceName: shift.device?.deviceName ?? null,
    openedByUserId: shift.openedByUserId,
    openedByName: shift.openedByUser.fullName,
    closedByUserId: shift.closedByUserId,
    closedByName: shift.closedByUser?.fullName ?? null,
    shiftNumber: shift.shiftNumber,
    status: shift.status as ShiftStatus,
    openingCash: shift.openingCash.toFixed(2),
    expectedCash,
    closingCashActual:
      shift.closingCashActual !== null
        ? shift.closingCashActual.toFixed(2)
        : null,
    cashDifference:
      shift.cashDifference !== null ? shift.cashDifference.toFixed(2) : null,
    totalSalesCount: isClosed ? shift.totalSalesCount : calc.totalSalesCount,
    voidedSalesCount: calc.voidedSalesCount,
    returnsCount: calc.returnsCount,
    totalSalesAmount: isClosed
      ? shift.totalSalesAmount.toFixed(2)
      : calc.totalSalesAmount.toFixed(2),
    cashSalesAmount: isClosed
      ? shift.cashSalesAmount.toFixed(2)
      : calc.cashSalesAmount.toFixed(2),
    qrisSalesAmount: calc.qrisSalesAmount.toFixed(2),
    transferSalesAmount: calc.transferSalesAmount.toFixed(2),
    nonCashSalesAmount: isClosed
      ? shift.nonCashSalesAmount.toFixed(2)
      : calc.nonCashSalesAmount.toFixed(2),
    cashRefundsAmount: isClosed
      ? shift.cashRefundsAmount.toFixed(2)
      : calc.cashRefundsAmount.toFixed(2),
    nonCashRefundsAmount: calc.nonCashRefundsAmount.toFixed(2),
    cashInTotal: isClosed
      ? shift.cashInTotal.toFixed(2)
      : calc.cashInTotal.toFixed(2),
    cashOutTotal: isClosed
      ? shift.cashOutTotal.toFixed(2)
      : calc.cashOutTotal.toFixed(2),
    openingNotes: shift.openingNotes,
    closingNotes: shift.closingNotes,
    openedAt: shift.openedAt.toISOString(),
    openedAtJakarta: formatJakartaDateTime(shift.openedAt),
    closedAt: shift.closedAt ? shift.closedAt.toISOString() : null,
    closedAtJakarta: shift.closedAt
      ? formatJakartaDateTime(shift.closedAt)
      : null,
    cashMovements: shift.cashMovements.map((m) => ({
      id: m.id,
      shiftId: m.shiftId,
      actorUserId: m.actorUserId,
      actorName: m.actorUser.fullName,
      movementType: m.movementType as ShiftCashMovementType,
      amount: m.amount.toFixed(2),
      reason: m.reason,
      occurredAt: m.occurredAt.toISOString(),
      occurredAtJakarta: formatJakartaDateTime(m.occurredAt),
    })),
  };
}

export const shiftRepository = {
  /**
   * Mengunci baris shift kasir secara eksplisit (FOR UPDATE) agar tutup shift,
   * kas masuk/keluar, dan pencatatan transaksi tidak saling bertabrakan.
   */
  async lockShiftRowInTx(
    tx: Prisma.TransactionClient,
    params: {
      shiftId: string;
      tenantId: string;
      storeId: string;
    },
  ): Promise<{ id: string; status: string; shiftNumber: string } | null> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; status: string; shiftNumber: string }>
    >`
      SELECT id, status, shiftNumber
      FROM cashier_shifts
      WHERE id = ${params.shiftId}
        AND tenantId = ${params.tenantId}
        AND storeId = ${params.storeId}
      FOR UPDATE
    `;
    return rows[0] ?? null;
  },

  /**
   * Cari ID shift aktif (OPEN) secara ketat per terminal (deviceId) dengan row lock
   * agar tidak pernah tercampur ke laci terminal lain maupun tertinggal saat tutup shift.
   */
  async findOpenShiftIdInTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      storeId: string;
      deviceId?: string | null;
    },
  ): Promise<string | null> {
    const rows = params.deviceId
      ? await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM cashier_shifts
          WHERE tenantId = ${params.tenantId}
            AND storeId = ${params.storeId}
            AND deviceId = ${params.deviceId}
            AND status = 'OPEN'
          ORDER BY openedAt DESC
          LIMIT 1
          FOR UPDATE
        `
      : await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id
          FROM cashier_shifts
          WHERE tenantId = ${params.tenantId}
            AND storeId = ${params.storeId}
            AND deviceId IS NULL
            AND status = 'OPEN'
          ORDER BY openedAt DESC
          LIMIT 1
          FOR UPDATE
        `;

    return rows[0]?.id ?? null;
  },

  /**
   * Cari shift pada terminal tertentu yang sedang aktif pada waktu soldAt (untuk sinkronisasi offline):
   * openedAt <= at dan (closedAt IS NULL atau closedAt >= at).
   */
  async findShiftAtTimeInTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      storeId: string;
      deviceId: string;
      at: Date;
    },
  ): Promise<{ id: string; status: string } | null> {
    const shift = await tx.cashierShift.findFirst({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        deviceId: params.deviceId,
        openedAt: { lte: params.at },
        OR: [{ closedAt: null }, { closedAt: { gte: params.at } }],
      },
      orderBy: { openedAt: "desc" },
      select: { id: true, status: true },
    });

    return shift ?? null;
  },

  async getActiveShift(params: {
    tenantId: string;
    storeId: string;
    deviceId?: string | null;
  }): Promise<CashierShiftDTO | null> {
    const shift = await prisma.cashierShift.findFirst({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        deviceId: params.deviceId ?? null,
        status: "OPEN",
      },
      include: SHIFT_INCLUDE,
      orderBy: { openedAt: "desc" },
    });

    return shift ? serializeShift(shift) : null;
  },

  async findById(
    tenantId: string,
    storeId: string,
    shiftId: string,
  ): Promise<CashierShiftDTO | null> {
    const shift = await prisma.cashierShift.findFirst({
      where: {
        id: shiftId,
        tenantId,
        storeId,
      },
      include: SHIFT_INCLUDE,
    });

    return shift ? serializeShift(shift) : null;
  },

  async listByStore(params: {
    tenantId: string;
    storeId: string;
    status?: ShiftStatus;
    limit?: number;
  }): Promise<CashierShiftDTO[]> {
    const rows = await prisma.cashierShift.findMany({
      where: {
        tenantId: params.tenantId,
        storeId: params.storeId,
        ...(params.status ? { status: params.status } : {}),
      },
      include: SHIFT_INCLUDE,
      orderBy: [{ openedAt: "desc" }, { createdAt: "desc" }],
      take: params.limit ?? 50,
    });

    return rows.map(serializeShift);
  },

  async openShiftAtomic(input: {
    tenantId: string;
    storeId: string;
    storeCode: string;
    deviceId: string | null;
    deviceCode?: string | null;
    actorUserId: string;
    openingCash: string;
    openingNotes?: string | null;
    ipAddress?: string | null;
  }): Promise<CashierShiftDTO> {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          // Cegah duplikasi shift OPEN pada terminal yang sama (tetap mengizinkan terminal lain paralel)
          const existingOpen = await tx.cashierShift.findFirst({
            where: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              deviceId: input.deviceId ?? null,
              status: "OPEN",
            },
            select: { id: true, shiftNumber: true },
          });

          if (existingOpen) {
            throw new ConflictError(
              `Shift ${existingOpen.shiftNumber} masih terbuka pada terminal ini. Tutup shift aktif terlebih dahulu sebelum membuka shift baru.`,
            );
          }

          const now = nowUtc();
          const dateSegment = getJakartaDateSegment(now);
          const cleanDeviceCode = input.deviceCode?.toUpperCase().trim();
          const deviceSegment = cleanDeviceCode ? `${cleanDeviceCode}-` : "";
          const prefix = `SHF-${input.storeCode}-${dateSegment}-${deviceSegment}`;

          const likePrefix = `${prefix.replace(/[!%_]/g, "!$&")}%`;
          const lastShifts = await tx.$queryRaw<
            Array<{ shiftNumber: string }>
          >`
            SELECT shiftNumber
            FROM cashier_shifts
            WHERE tenantId = ${input.tenantId}
              AND shiftNumber LIKE ${likePrefix} ESCAPE '!'
            ORDER BY CHAR_LENGTH(shiftNumber) DESC, shiftNumber DESC
            LIMIT 1
          `;
          const lastShift = lastShifts[0] ?? null;

          let nextSeq = 1;
          if (lastShift) {
            const suffix = lastShift.shiftNumber.slice(prefix.length);
            const parsed = Number.parseInt(suffix, 10);
            if (!Number.isNaN(parsed) && parsed >= 1) {
              nextSeq = parsed + 1;
            }
          }
          const shiftNumber = `${prefix}${String(nextSeq).padStart(3, "0")}`;
          const openingCash = new Decimal(input.openingCash).toDecimalPlaces(
            2,
            Decimal.ROUND_HALF_UP,
          );

          const created = await tx.cashierShift.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              deviceId: input.deviceId,
              openedByUserId: input.actorUserId,
              shiftNumber,
              status: "OPEN",
              openingCash: openingCash.toFixed(2),
              openingNotes: input.openingNotes?.trim() || null,
              openedAt: now,
            },
            include: SHIFT_INCLUDE,
          });

          await tx.auditLog.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              actorUserId: input.actorUserId,
              deviceId: input.deviceId,
              action: "SHIFT_OPENED",
              entityType: "CASHIER_SHIFT",
              entityId: created.id,
              metadata: JSON.stringify({
                shiftNumber,
                deviceCode: cleanDeviceCode ?? null,
                openingCash: openingCash.toFixed(2),
                openingNotes: created.openingNotes,
              }),
              ipAddress: input.ipAddress ?? null,
            },
          });

          return serializeShift(created);
        }),
      {
        exhaustedMessage:
          "Terjadi pembukaan shift bersamaan. Silakan coba klik Buka Shift sekali lagi.",
      },
    );
  },

  async addCashMovementAtomic(input: {
    tenantId: string;
    storeId: string;
    shiftId: string;
    actorUserId: string;
    deviceId: string | null;
    movementType: ShiftCashMovementType;
    amount: string;
    reason: string;
    ipAddress?: string | null;
  }): Promise<CashierShiftDTO> {
    return runWithTransactionRetry(() =>
      prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const shift = await shiftRepository.lockShiftRowInTx(tx, {
          shiftId: input.shiftId,
          tenantId: input.tenantId,
          storeId: input.storeId,
        });

        if (!shift) {
          throw new NotFoundError("Data shift kasir tidak ditemukan.");
        }

        if (shift.status !== "OPEN") {
          throw new ConflictError(
            "Tidak dapat mencatat kas masuk/keluar pada shift yang sudah ditutup.",
          );
        }

        const now = nowUtc();
        const amount = new Decimal(input.amount).toDecimalPlaces(
          2,
          Decimal.ROUND_HALF_UP,
        );

        await tx.shiftCashMovement.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            shiftId: shift.id,
            actorUserId: input.actorUserId,
            movementType: input.movementType,
            amount: amount.toFixed(2),
            reason: input.reason.trim(),
            occurredAt: now,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            actorUserId: input.actorUserId,
            deviceId: input.deviceId,
            action: "SHIFT_CASH_MOVEMENT",
            entityType: "CASHIER_SHIFT",
            entityId: shift.id,
            metadata: JSON.stringify({
              shiftNumber: shift.shiftNumber,
              movementType: input.movementType,
              amount: amount.toFixed(2),
              reason: input.reason.trim(),
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        const updated = await tx.cashierShift.findUniqueOrThrow({
          where: { id: shift.id },
          include: SHIFT_INCLUDE,
        });

        return serializeShift(updated);
      }),
    );
  },

  async closeShiftAtomic(input: {
    tenantId: string;
    storeId: string;
    shiftId: string;
    actorUserId: string;
    deviceId: string | null;
    closingCashActual: string;
    closingNotes?: string | null;
    ipAddress?: string | null;
  }): Promise<CashierShiftDTO> {
    return runWithTransactionRetry(() =>
      prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const lockedShift = await shiftRepository.lockShiftRowInTx(tx, {
          shiftId: input.shiftId,
          tenantId: input.tenantId,
          storeId: input.storeId,
        });

        if (!lockedShift) {
          throw new NotFoundError("Data shift kasir tidak ditemukan.");
        }

        if (lockedShift.status === "CLOSED") {
          throw new ConflictError("Shift kasir ini sudah ditutup sebelumnya.");
        }

        const existing = await tx.cashierShift.findFirst({
          where: {
            id: input.shiftId,
            tenantId: input.tenantId,
            storeId: input.storeId,
          },
          include: SHIFT_INCLUDE,
        });

        if (!existing) {
          throw new NotFoundError("Data shift kasir tidak ditemukan.");
        }

        if (existing.status === "CLOSED") {
          throw new ConflictError("Shift kasir ini sudah ditutup sebelumnya.");
        }

        const now = nowUtc();
        const calc = calculateShiftReconciliation({
          openingCash: existing.openingCash.toString(),
          sales: existing.sales.map((s) => ({
            status: s.status,
            grandTotal: s.grandTotal.toString(),
            changeTotal: s.changeTotal.toString(),
            payments: s.payments.map((p) => ({
              paymentMethod: p.paymentMethod,
              amount: p.amount.toString(),
            })),
          })),
          returns: existing.saleReturns.map((r) => ({
            refundMethod: r.refundMethod,
            refundTotal: r.refundTotal.toString(),
          })),
          movements: existing.cashMovements.map((m) => ({
            movementType: m.movementType,
            amount: m.amount.toString(),
          })),
        });

        const closingCashActual = new Decimal(
          input.closingCashActual,
        ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const cashDifference = calculateCashDifference(
          closingCashActual,
          calc.expectedCash,
        );

        const closeResult = await tx.cashierShift.updateMany({
          where: { id: existing.id, status: "OPEN" },
          data: {
            status: "CLOSED",
            closedByUserId: input.actorUserId,
            closedAt: now,
            expectedCash: calc.expectedCash.toFixed(2),
            closingCashActual: closingCashActual.toFixed(2),
            cashDifference: cashDifference.toFixed(2),
            totalSalesCount: calc.totalSalesCount,
            totalSalesAmount: calc.totalSalesAmount.toFixed(2),
            cashSalesAmount: calc.cashSalesAmount.toFixed(2),
            nonCashSalesAmount: calc.nonCashSalesAmount.toFixed(2),
            cashRefundsAmount: calc.cashRefundsAmount.toFixed(2),
            cashInTotal: calc.cashInTotal.toFixed(2),
            cashOutTotal: calc.cashOutTotal.toFixed(2),
            closingNotes: input.closingNotes?.trim() || null,
          },
        });

        if (closeResult.count === 0) {
          throw new ConflictError("Shift kasir ini sudah ditutup sebelumnya.");
        }

        const updated = await tx.cashierShift.findUniqueOrThrow({
          where: { id: existing.id },
          include: SHIFT_INCLUDE,
        });

        await tx.auditLog.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            actorUserId: input.actorUserId,
            deviceId: input.deviceId,
            action: "SHIFT_CLOSED",
            entityType: "CASHIER_SHIFT",
            entityId: existing.id,
            metadata: JSON.stringify({
              shiftNumber: existing.shiftNumber,
              expectedCash: calc.expectedCash.toFixed(2),
              closingCashActual: closingCashActual.toFixed(2),
              cashDifference: cashDifference.toFixed(2),
              totalSalesCount: calc.totalSalesCount,
              totalSalesAmount: calc.totalSalesAmount.toFixed(2),
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return serializeShift(updated);
      }),
    );
  },
};
