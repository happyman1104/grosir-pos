import { NextResponse, type NextRequest } from "next/server";
import { startConsumerChatSchema } from "@/features/chat/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { chatMessageLimiter } from "@/server/auth/rate-limit";
import { chatRepository } from "@/server/repositories/chat.repository";

export async function GET() {
  try {
    const consumer = await requireConsumerContext();
    const data = await chatRepository.listConsumerThreads({
      consumerAccountId: consumer.id,
    });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const consumer = await requireConsumerContext();
    const body = await request.json();
    const parsed = startConsumerChatSchema.parse(body);

    if (parsed.body) {
      const rate = chatMessageLimiter.consume(`consumer:${consumer.id}`);
      if (!rate.allowed) {
        throw new TooManyRequestsError(
          `Terlalu banyak pesan dalam waktu singkat. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
          rate.retryAfterSeconds,
        );
      }
    }

    const data = await chatRepository.getOrCreateConsumerStoreThread({
      consumerAccountId: consumer.id,
      customerName: consumer.fullName,
      customerPhone: consumer.phone,
      storeId: parsed.storeId,
      initialBody: parsed.body,
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}
