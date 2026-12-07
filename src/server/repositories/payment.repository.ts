import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, nowUtc } from "@/lib/date";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { OptimisticLockError, runWithTransactionRetry } from "@/lib/retry";
import { isDevPaymentSimulationAllowed } from "@/server/payments/gateway";
import {
  getActivePaymentSigningKey,
  verifyMidtransSignatureKey,
} from "@/server/payments/signature";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";
import type {
  DigitalPaymentChannel,
  PaymentProvider,
  PaymentTxStatus,
} from "@/types/enums";
import type { PaymentTransactionDTO } from "@/types/o2o";

const LAZY_SWEEP_INTERVAL_MS = 60_000;
let lastExpirySweepAt = 0;

export function serializePaymentTransaction(
  row: {
    id: string;
    provider: string;
    channel: string;
    externalOrderId: string;
    providerTransactionId: string | null;
    grossAmount: Prisma.Decimal;
    status: string;
    qrString: string | null;
    vaNumber: string | null;
    bankCode: string | null;
    paymentUrl: string | null;
    expiresAt: Date;
    paidAt: Date | null;
  },
  options?: { maskSensitive?: boolean },
): PaymentTransactionDTO {
  const provider = (
    row.provider === "MIDTRANS" ? "MIDTRANS" : "MOCK"
  ) as PaymentProvider;

  return {
    id: row.id,
    provider,
    channel: row.channel as DigitalPaymentChannel,
    externalOrderId: row.externalOrderId,
    providerTransactionId: options?.maskSensitive
      ? null
      : row.providerTransactionId,
    grossAmount: row.grossAmount.toFixed(2),
    status: row.status as PaymentTxStatus,
    qrString: options?.maskSensitive ? null : row.qrString,
    vaNumber: options?.maskSensitive ? null : row.vaNumber,
    bankCode: row.bankCode,
    paymentUrl: options?.maskSensitive ? null : row.paymentUrl,
    expiresAt: row.expiresAt.toISOString(),
    expiresAtJakarta: formatJakartaDateTime(row.expiresAt),
    paidAtJakarta: row.paidAt ? formatJakartaDateTime(row.paidAt) : null,
    canSimulateDev:
      !options?.maskSensitive &&
      row.status === "PENDING" &&
      isDevPaymentSimulationAllowed(provider),
  };
}

/**
 * Membatalkan pesanan yang belum dibayar karena kedaluwarsa secara atomik di dalam transaksi:
 * melepas reservedQty, mengembalikan kuota voucher, dan mengembalikan poin member.
 */
async function expireSingleOrderInTx(
  tx: Prisma.TransactionClient,
  orderId: string,
  reason: string,
  now: Date,
): Promise<boolean> {
  const order = await tx.onlineOrder.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order) return false;
  if (
    order.paymentStatus === "PAID" ||
    order.status === "COMPLETED" ||
    order.status === "CANCELLED"
  ) {
    return false;
  }

  // Lepaskan stok yang ditahan (jika sudah sempat dikonfirmasi)
  if (order.stockReserved) {
    const qtyByProduct = new Map<string, Decimal>();
    for (const item of order.items) {
      const prev = qtyByProduct.get(item.productId) ?? new Decimal(0);
      qtyByProduct.set(
        item.productId,
        prev.plus(new Decimal(item.qtyBase.toString())),
      );
    }

    for (const [productId, releaseQty] of qtyByProduct.entries()) {
      const sb = await tx.stockBalance.findUnique({
        where: {
          storeId_productId: {
            storeId: order.storeId,
            productId,
          },
        },
      });
      if (!sb) continue;
      const nextReserved = Decimal.max(
        new Decimal(0),
        new Decimal(sb.reservedQty.toString()).minus(releaseQty),
      ).toDecimalPlaces(3);

      const upd = await tx.stockBalance.updateMany({
        where: { id: sb.id, version: sb.version },
        data: {
          reservedQty: nextReserved.toFixed(3),
          version: { increment: 1 },
        },
      });
      if (upd.count === 0) {
        throw new OptimisticLockError(
          "Saldo stok berubah saat proses auto-expire pesanan.",
        );
      }
    }
  }

  const cancelGuard = await tx.onlineOrder.updateMany({
    where: {
      id: order.id,
      status: order.status,
      paymentStatus: "UNPAID",
      stockReserved: order.stockReserved,
    },
    data: {
      status: "CANCELLED",
      stockReserved: false,
      cancelReason: reason,
      cancelledAt: now,
    },
  });

  if (cancelGuard.count === 0) {
    return false;
  }

  await tx.paymentTransaction.updateMany({
    where: {
      onlineOrderId: order.id,
      status: "PENDING",
    },
    data: {
      status: "EXPIRED",
    },
  });

  if (order.promoVoucherId) {
    await tx.promoVoucher.updateMany({
      where: { id: order.promoVoucherId, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
  }

  if (order.customerId && order.loyaltyPointsRedeemed > 0) {
    await loyaltyRepository.recordLoyaltyPointDeltaInTx(tx, {
      tenantId: order.tenantId,
      customerId: order.customerId,
      entryType: "REVERSAL",
      pointsDelta: order.loyaltyPointsRedeemed,
      referenceType: "ONLINE_ORDER",
      referenceId: order.id,
      notes: `Pengembalian poin karena pesanan ${order.orderNumber} kedaluwarsa`,
    });
  }

  await tx.auditLog.create({
    data: {
      tenantId: order.tenantId,
      storeId: order.storeId,
      action: "ONLINE_ORDER_AUTO_EXPIRED",
      entityType: "ONLINE_ORDER",
      entityId: order.id,
      metadata: JSON.stringify({
        orderNumber: order.orderNumber,
        reason,
        releasedStock: order.stockReserved,
      }),
    },
  });

  return true;
}

export const paymentRepository = {
  async processWebhookNotificationAtomic(input: {
    orderId: string;
    statusCode: string;
    grossAmount: string;
    signatureKey: string;
    transactionStatus: string;
    fraudStatus?: string;
    transactionId?: string;
    rawPayload: string;
    ipAddress?: string | null;
  }): Promise<{
    paymentId: string;
    orderNumber: string;
    resultingStatus: PaymentTxStatus;
    alreadyProcessed: boolean;
  }> {
    return runWithTransactionRetry(
      () =>
        prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const paymentTx = await tx.paymentTransaction.findUnique({
            where: { externalOrderId: input.orderId },
            include: {
              onlineOrder: {
                select: {
                  id: true,
                  orderNumber: true,
                  status: true,
                  paymentStatus: true,
                },
              },
            },
          });

          if (!paymentTx) {
            throw new NotFoundError(
              `Transaksi pembayaran "${input.orderId}" tidak ditemukan.`,
            );
          }

          const provider = (
            paymentTx.provider === "MIDTRANS" ? "MIDTRANS" : "MOCK"
          ) as PaymentProvider;
          const signingKey = getActivePaymentSigningKey(provider);

          const isValidSig = verifyMidtransSignatureKey({
            orderId: input.orderId,
            statusCode: input.statusCode,
            grossAmount: input.grossAmount,
            serverKey: signingKey,
            providedSignature: input.signatureKey,
          });

          if (!isValidSig) {
            throw new ForbiddenError(
              "Tanda tangan webhook pembayaran (signature_key) tidak valid.",
            );
          }

          const incomingAmount = new Decimal(input.grossAmount).toDecimalPlaces(2);
          const expectedAmount = new Decimal(
            paymentTx.grossAmount.toString(),
          ).toDecimalPlaces(2);
          if (!incomingAmount.eq(expectedAmount)) {
            throw new AppError(
              "Nominal pembayaran webhook tidak sesuai dengan nominal tagihan.",
              400,
            );
          }

          const txStatusLower = input.transactionStatus.toLowerCase();
          const fraudLower = input.fraudStatus?.toLowerCase() ?? "accept";
          const now = nowUtc();

          const isSettled =
            txStatusLower === "settlement" ||
            (txStatusLower === "capture" && fraudLower === "accept");
          const isExpiredOrFailed =
            txStatusLower === "expire" ||
            txStatusLower === "cancel" ||
            txStatusLower === "deny" ||
            txStatusLower === "failure";

          if (isSettled) {
            if (paymentTx.status === "PAID") {
              return {
                paymentId: paymentTx.id,
                orderNumber: paymentTx.onlineOrder.orderNumber,
                resultingStatus: "PAID" as PaymentTxStatus,
                alreadyProcessed: true,
              };
            }

            await tx.paymentTransaction.update({
              where: { id: paymentTx.id },
              data: {
                status: "PAID",
                paidAt: now,
                providerTransactionId:
                  input.transactionId ?? paymentTx.providerTransactionId,
                rawResponse: input.rawPayload.slice(0, 4000),
              },
            });

            if (paymentTx.onlineOrder.status !== "CANCELLED") {
              await tx.onlineOrder.update({
                where: { id: paymentTx.onlineOrder.id },
                data: {
                  paymentStatus: "PAID",
                  paymentReference:
                    input.transactionId ??
                    paymentTx.providerTransactionId ??
                    paymentTx.externalOrderId,
                },
              });
            }

            await tx.auditLog.create({
              data: {
                tenantId: paymentTx.tenantId,
                storeId: paymentTx.storeId,
                action: "PAYMENT_WEBHOOK_PAID",
                entityType: "PAYMENT_TRANSACTION",
                entityId: paymentTx.id,
                metadata: JSON.stringify({
                  orderNumber: paymentTx.onlineOrder.orderNumber,
                  provider: paymentTx.provider,
                  channel: paymentTx.channel,
                  grossAmount: paymentTx.grossAmount.toFixed(2),
                  providerTransactionId:
                    input.transactionId ?? paymentTx.providerTransactionId,
                }),
                ipAddress: input.ipAddress ?? null,
              },
            });

            return {
              paymentId: paymentTx.id,
              orderNumber: paymentTx.onlineOrder.orderNumber,
              resultingStatus: "PAID" as PaymentTxStatus,
              alreadyProcessed: false,
            };
          }

          if (isExpiredOrFailed) {
            const nextTxStatus: PaymentTxStatus =
              txStatusLower === "expire" ? "EXPIRED" : "FAILED";
            if (paymentTx.status === "PAID") {
              return {
                paymentId: paymentTx.id,
                orderNumber: paymentTx.onlineOrder.orderNumber,
                resultingStatus: "PAID" as PaymentTxStatus,
                alreadyProcessed: true,
              };
            }

            await tx.paymentTransaction.update({
              where: { id: paymentTx.id },
              data: {
                status: nextTxStatus,
                rawResponse: input.rawPayload.slice(0, 4000),
              },
            });

            const reason =
              nextTxStatus === "EXPIRED"
                ? "Batas waktu pembayaran digital telah berakhir (otomatis dibatalkan)."
                : "Pembayaran digital dibatalkan atau ditolak oleh penyedia pembayaran.";

            await expireSingleOrderInTx(tx, paymentTx.onlineOrder.id, reason, now);

            return {
              paymentId: paymentTx.id,
              orderNumber: paymentTx.onlineOrder.orderNumber,
              resultingStatus: nextTxStatus,
              alreadyProcessed: false,
            };
          }

          // Status masih PENDING / lainnya
          return {
            paymentId: paymentTx.id,
            orderNumber: paymentTx.onlineOrder.orderNumber,
            resultingStatus: paymentTx.status as PaymentTxStatus,
            alreadyProcessed: true,
          };
        }),
      { maxAttempts: 3 },
    );
  },

  async expireOverdueOrdersBatch(params?: {
    limit?: number;
  }): Promise<{ expiredCount: number }> {
    const now = nowUtc();
    const candidates = await prisma.onlineOrder.findMany({
      where: {
        status: { in: ["NEW", "CONFIRMED"] },
        paymentStatus: "UNPAID",
        paymentExpiresAt: { lt: now },
      },
      select: { id: true },
      take: Math.min(Math.max(1, params?.limit ?? 25), 100),
    });

    let expiredCount = 0;
    for (const candidate of candidates) {
      try {
        const didExpire = await runWithTransactionRetry(
          () =>
            prisma.$transaction((tx) =>
              expireSingleOrderInTx(
                tx,
                candidate.id,
                "Batas waktu pembayaran berakhir (auto-expire).",
                now,
              ),
            ),
          { maxAttempts: 2 },
        );
        if (didExpire) expiredCount++;
      } catch {
        // Lanjutkan ke pesanan berikutnya jika satu pesanan sedang dikunci
      }
    }

    return { expiredCount };
  },

  triggerLazyExpirySweep(): void {
    const nowMs = Date.now();
    if (nowMs - lastExpirySweepAt < LAZY_SWEEP_INTERVAL_MS) {
      return;
    }
    lastExpirySweepAt = nowMs;
    void this.expireOverdueOrdersBatch({ limit: 15 }).catch(() => {});
  },
};
