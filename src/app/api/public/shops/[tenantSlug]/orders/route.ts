import { NextResponse, type NextRequest } from "next/server";
import { publicCheckoutSchema } from "@/features/o2o/schemas";
import { AppError, handleApiError } from "@/lib/errors";
import {
  extractClientIp,
  publicOrderIpLimiter,
} from "@/server/auth/rate-limit";
import { o2oService } from "@/server/services/o2o.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  try {
    const ipAddress = extractClientIp(request.headers);
    const rateStatus = publicOrderIpLimiter.consume(ipAddress);
    if (!rateStatus.allowed) {
      throw new AppError(
        `Terlalu banyak permintaan pesanan dalam waktu singkat. Coba lagi dalam ${rateStatus.retryAfterSeconds} detik.`,
        429,
      );
    }

    const { tenantSlug } = await context.params;
    const body = await request.json();
    const parsed = publicCheckoutSchema.parse(body);

    const created = await o2oService.createPublicOrder(
      tenantSlug,
      parsed,
      ipAddress,
    );

    return NextResponse.json(
      {
        success: true,
        message: `Pesanan ${created.orderNumber} berhasil dikirim ke toko.`,
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
