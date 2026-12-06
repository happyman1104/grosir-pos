import { NextResponse, type NextRequest } from "next/server";
import { validateVoucherSchema } from "@/features/loyalty/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import {
  extractClientIp,
  reportQueryLimiter,
} from "@/server/auth/rate-limit";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  try {
    const ip = extractClientIp(request.headers);
    const limit = reportQueryLimiter.consume(`voucher:${ip}`);
    if (!limit.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak percobaan cek voucher. Silakan tunggu sebentar.",
        limit.retryAfterSeconds,
      );
    }

    const { tenantSlug } = await context.params;
    const body = await request.json();
    const parsed = validateVoucherSchema.parse(body);

    const result = await loyaltyRepository.validatePublicVoucher(
      tenantSlug,
      parsed,
    );

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
