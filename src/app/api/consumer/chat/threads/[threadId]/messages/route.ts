import { NextResponse, type NextRequest } from "next/server";
import { sendChatMessageSchema } from "@/features/chat/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { chatMessageLimiter } from "@/server/auth/rate-limit";
import { chatRepository } from "@/server/repositories/chat.repository";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ threadId: string }> },
) {
  try {
    const consumer = await requireConsumerContext();
    const { threadId } = await context.params;

    const data = await chatRepository.getConsumerThreadWithMessages({
      consumerAccountId: consumer.id,
      threadId,
      markRead: true,
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ threadId: string }> },
) {
  try {
    const consumer = await requireConsumerContext();
    const rate = chatMessageLimiter.consume(`consumer:${consumer.id}`);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak pesan dalam waktu singkat. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        rate.retryAfterSeconds,
      );
    }

    const { threadId } = await context.params;
    const body = await request.json();
    const parsed = sendChatMessageSchema.parse(body);

    const data = await chatRepository.sendConsumerMessage({
      consumerAccountId: consumer.id,
      customerName: consumer.fullName,
      threadId,
      body: parsed.body,
    });

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
