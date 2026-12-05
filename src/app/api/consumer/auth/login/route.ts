import { NextResponse, type NextRequest } from "next/server";
import { consumerLoginSchema } from "@/features/consumer/schemas";
import { normalizeWhatsappNumber } from "@/features/o2o/calculations";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import {
  consumerLoginIpLimiter,
  consumerLoginLimiter,
  consumerLoginPhoneLimiter,
  extractClientIp,
} from "@/server/auth/rate-limit";
import { consumerService } from "@/server/services/consumer.service";

export async function POST(request: NextRequest) {
  const ipAddress = extractClientIp(request.headers);
  let rateKey: string | null = null;
  let phoneRateKey: string | null = null;
  try {
    const ipRate = consumerLoginIpLimiter.check(ipAddress);
    if (!ipRate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan masuk gagal dari jaringan ini. Coba lagi dalam ${ipRate.retryAfterSeconds} detik.`,
        ipRate.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = consumerLoginSchema.parse(body);

    const normalizedPhone =
      normalizeWhatsappNumber(parsed.phone) ?? parsed.phone;
    rateKey = `${ipAddress}:${normalizedPhone}`;
    phoneRateKey = normalizedPhone;

    const rate = consumerLoginLimiter.check(rateKey);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan masuk gagal. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        rate.retryAfterSeconds,
      );
    }

    const phoneRate = consumerLoginPhoneLimiter.check(phoneRateKey);
    if (!phoneRate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan masuk gagal untuk nomor ini. Coba lagi dalam ${phoneRate.retryAfterSeconds} detik.`,
        phoneRate.retryAfterSeconds,
      );
    }

    const profile = await consumerService.login(parsed);
    consumerLoginLimiter.reset(rateKey);
    consumerLoginPhoneLimiter.reset(phoneRateKey);

    return NextResponse.json({
      success: true,
      message: "Berhasil masuk ke akun pembeli.",
      data: profile,
    });
  } catch (error) {
    if (!(error instanceof TooManyRequestsError)) {
      consumerLoginIpLimiter.consume(ipAddress);
      if (rateKey) {
        consumerLoginLimiter.consume(rateKey);
      }
      if (phoneRateKey) {
        consumerLoginPhoneLimiter.consume(phoneRateKey);
      }
    }
    return handleApiError(error);
  }
}
