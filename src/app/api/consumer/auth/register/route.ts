import { NextResponse, type NextRequest } from "next/server";
import { consumerRegisterSchema } from "@/features/consumer/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import {
  consumerRegisterLimiter,
  extractClientIp,
} from "@/server/auth/rate-limit";
import { consumerService } from "@/server/services/consumer.service";

export async function POST(request: NextRequest) {
  try {
    const ipAddress = extractClientIp(request.headers);
    const rate = consumerRegisterLimiter.consume(ipAddress);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak pendaftaran akun dari jaringan ini. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        rate.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = consumerRegisterSchema.parse(body);
    const profile = await consumerService.register(parsed);

    return NextResponse.json(
      {
        success: true,
        message: "Akun pembeli berhasil dibuat.",
        data: profile,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
