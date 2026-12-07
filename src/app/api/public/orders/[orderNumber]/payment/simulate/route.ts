import { NextResponse, type NextRequest } from "next/server";
import { simulatePaymentSchema } from "@/features/o2o/schemas";
import { prisma } from "@/infrastructure/database/prisma";
import {
  AppError,
  ForbiddenError,
  handleApiError,
  NotFoundError,
} from "@/lib/errors";
import { getVerifiedConsumerContext } from "@/server/auth/consumer-guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { isDevPaymentSimulationAllowed } from "@/server/payments/gateway";
import {
  computeMidtransSignatureKey,
  getActivePaymentSigningKey,
} from "@/server/payments/signature";
import { isOrderPublicTokenValid } from "@/server/repositories/chat.repository";
import { paymentRepository } from "@/server/repositories/payment.repository";

/**
 * Endpoint simulator pembayaran lokal KHUSUS mode MOCK & non-produksi.
 * Menjalankan jalur webhook yang sama persis lengkap dengan verifikasi tanda tangan SHA-512.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    if (!isDevPaymentSimulationAllowed()) {
      throw new ForbiddenError(
        "Simulasi pembayaran hanya tersedia pada mode pengembangan (PAYMENT_PROVIDER=MOCK).",
      );
    }

    const { orderNumber } = await context.params;
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("t");

    const consumer = await getVerifiedConsumerContext();
    const body = await request.json();
    const parsed = simulatePaymentSchema.parse(body);

    const order = await prisma.onlineOrder.findUnique({
      where: { orderNumber: orderNumber.trim().toUpperCase() },
      include: {
        paymentTransactions: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (!order) {
      throw new NotFoundError("Pesanan tidak ditemukan.");
    }

    const hasValidToken = isOrderPublicTokenValid(order.publicToken, token);
    const isOwnerConsumer = Boolean(
      consumer && order.consumerAccountId === consumer.id,
    );
    if (!hasValidToken && !isOwnerConsumer) {
      throw new ForbiddenError(
        "Anda tidak memiliki izin untuk mensimulasikan pembayaran pesanan ini.",
      );
    }

    const latestTx = order.paymentTransactions[0];
    if (!latestTx || latestTx.provider !== "MOCK") {
      throw new AppError(
        "Pesanan ini tidak memiliki tagihan simulator yang aktif.",
        400,
      );
    }

    const statusCode = parsed.action === "PAID" ? "200" : "202";
    const transactionStatus =
      parsed.action === "PAID" ? "settlement" : "expire";
    const grossAmount = latestTx.grossAmount.toFixed(2);
    const signingKey = getActivePaymentSigningKey("MOCK");
    const signatureKey = computeMidtransSignatureKey({
      orderId: latestTx.externalOrderId,
      statusCode,
      grossAmount,
      serverKey: signingKey,
    });

    const mockWebhookBody = {
      order_id: latestTx.externalOrderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      signature_key: signatureKey,
      transaction_status: transactionStatus,
      fraud_status: "accept",
      transaction_id: latestTx.providerTransactionId ?? `MOCK-${latestTx.id.slice(0, 8)}`,
    };

    const result = await paymentRepository.processWebhookNotificationAtomic({
      orderId: mockWebhookBody.order_id,
      statusCode: mockWebhookBody.status_code,
      grossAmount: mockWebhookBody.gross_amount,
      signatureKey: mockWebhookBody.signature_key,
      transactionStatus: mockWebhookBody.transaction_status,
      fraudStatus: mockWebhookBody.fraud_status,
      transactionId: mockWebhookBody.transaction_id,
      rawPayload: JSON.stringify(mockWebhookBody),
      ipAddress: extractClientIpOrNull(request.headers),
    });

    return NextResponse.json({
      success: true,
      message:
        parsed.action === "PAID"
          ? "Simulasi pembayaran berhasil. Pesanan kini berstatus Lunas."
          : "Simulasi kedaluwarsa selesai. Pesanan otomatis dibatalkan.",
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
