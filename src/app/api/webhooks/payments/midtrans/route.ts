import { NextResponse, type NextRequest } from "next/server";
import { midtransWebhookSchema } from "@/features/o2o/schemas";
import { handleApiError } from "@/lib/errors";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { paymentRepository } from "@/server/repositories/payment.repository";

/**
 * Webhook resmi penerima notifikasi status pembayaran (kompatibel Midtrans Core API
 * & Simulator MOCK). Diamankan oleh verifikasi SHA-512 signature_key constant-time.
 */
export async function POST(request: NextRequest) {
  try {
    const rawText = await request.text();
    const jsonBody = JSON.parse(rawText);
    const parsed = midtransWebhookSchema.parse(jsonBody);

    const result = await paymentRepository.processWebhookNotificationAtomic({
      orderId: parsed.order_id,
      statusCode: parsed.status_code,
      grossAmount: parsed.gross_amount,
      signatureKey: parsed.signature_key,
      transactionStatus: parsed.transaction_status,
      fraudStatus: parsed.fraud_status,
      transactionId: parsed.transaction_id,
      rawPayload: rawText,
      ipAddress: extractClientIpOrNull(request.headers),
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
