import { NextResponse, type NextRequest } from "next/server";
import { toggleFavoriteSchema } from "@/features/loyalty/schemas";
import { handleApiError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";

export async function GET(request: NextRequest) {
  try {
    const consumer = await requireConsumerContext();
    const { searchParams } = new URL(request.url);
    const tenantSlug = searchParams.get("tenantSlug")?.trim() || undefined;

    const items = await loyaltyRepository.listConsumerFavorites({
      consumerAccountId: consumer.id,
      tenantSlug,
    });

    return NextResponse.json({
      success: true,
      data: items,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const consumer = await requireConsumerContext();
    const body = await request.json();
    const parsed = toggleFavoriteSchema.parse(body);

    const result = await loyaltyRepository.toggleConsumerFavorite({
      consumerAccountId: consumer.id,
      tenantSlug: parsed.tenantSlug,
      productId: parsed.productId,
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
