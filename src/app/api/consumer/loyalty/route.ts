import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";

export async function GET(request: NextRequest) {
  try {
    const consumer = await requireConsumerContext();
    const { searchParams } = new URL(request.url);
    const tenantSlug = searchParams.get("tenantSlug")?.trim() || undefined;

    const summaries = await loyaltyRepository.getConsumerLoyaltySummaries({
      consumerPhone: consumer.phone,
      tenantSlug,
    });

    return NextResponse.json({
      success: true,
      data: summaries,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
