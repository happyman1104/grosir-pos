import { NextResponse, type NextRequest } from "next/server";
import { consumerChangePasswordSchema } from "@/features/consumer/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { consumerChangePasswordLimiter } from "@/server/auth/rate-limit";
import { consumerService } from "@/server/services/consumer.service";

export async function POST(request: NextRequest) {
  let consumerId: string | null = null;
  try {
    const consumer = await requireConsumerContext();
    consumerId = consumer.id;

    const rate = consumerChangePasswordLimiter.check(consumer.id);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan ubah kata sandi. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        rate.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = consumerChangePasswordSchema.parse(body);

    await consumerService.changePassword(consumer, parsed);
    consumerChangePasswordLimiter.reset(consumer.id);

    return NextResponse.json({
      success: true,
      message: "Kata sandi akun pembeli berhasil diperbarui.",
    });
  } catch (error) {
    if (consumerId && !(error instanceof TooManyRequestsError)) {
      consumerChangePasswordLimiter.consume(consumerId);
    }
    return handleApiError(error);
  }
}
