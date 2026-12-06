import { NextResponse, type NextRequest } from "next/server";
import { sendGuestOrderChatSchema } from "@/features/chat/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { getVerifiedConsumerContext } from "@/server/auth/consumer-guard";
import {
  chatMessageLimiter,
  extractClientIpOrNull,
} from "@/server/auth/rate-limit";
import { chatRepository } from "@/server/repositories/chat.repository";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    const { orderNumber } = await context.params;
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("t") ?? searchParams.get("token");
    const consumer = await getVerifiedConsumerContext();

    const data = await chatRepository.getPublicOrderChat({
      orderNumber,
      token,
      consumerAccountId: consumer?.id ?? null,
      markRead: true,
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    const { orderNumber } = await context.params;
    const consumer = await getVerifiedConsumerContext();
    const ip = extractClientIpOrNull(request.headers) ?? "unknown";
    const rateKey = consumer
      ? `consumer:${consumer.id}`
      : `guest:${orderNumber.toUpperCase()}:${ip}`;
    const rate = chatMessageLimiter.consume(rateKey);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak pesan dalam waktu singkat. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        rate.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = sendGuestOrderChatSchema.parse(body);

    const data = await chatRepository.sendPublicOrderChat({
      orderNumber,
      token: parsed.token ?? null,
      consumerAccountId: consumer?.id ?? null,
      body: parsed.body,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
