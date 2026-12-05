import { NextResponse, type NextRequest } from "next/server";
import { consumerCancelOrderSchema } from "@/features/consumer/schemas";
import { handleApiError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { extractClientIp } from "@/server/auth/rate-limit";
import { o2oService } from "@/server/services/o2o.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const consumer = await requireConsumerContext();
    const { orderId } = await context.params;
    const ipAddress = extractClientIp(request.headers);

    let rawBody: unknown = {};
    try {
      const text = await request.text();
      if (text.trim().length > 0) {
        rawBody = JSON.parse(text);
      }
    } catch {
      rawBody = {};
    }

    const parsed = consumerCancelOrderSchema.parse(rawBody);
    const updated = await o2oService.cancelOrderByConsumer(
      consumer,
      orderId,
      parsed.reason,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Pesanan ${updated.orderNumber} berhasil dibatalkan.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
