import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { getVerifiedConsumerContext } from "@/server/auth/consumer-guard";
import {
  extractClientIp,
  publicOrderTrackIpLimiter,
} from "@/server/auth/rate-limit";
import { o2oService } from "@/server/services/o2o.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    const ipAddress = extractClientIp(request.headers);
    const rate = publicOrderTrackIpLimiter.consume(ipAddress);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak permintaan pelacakan pesanan. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        rate.retryAfterSeconds,
      );
    }

    const { orderNumber } = await context.params;
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("t");
    const consumer = await getVerifiedConsumerContext();

    const order = await o2oService.trackPublicOrder(orderNumber, token, {
      viewerConsumerId: consumer?.id ?? null,
    });

    return NextResponse.json({
      success: true,
      data: order,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
