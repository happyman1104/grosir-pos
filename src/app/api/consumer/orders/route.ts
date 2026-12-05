import { NextResponse, type NextRequest } from "next/server";
import { listConsumerOrdersQuerySchema } from "@/features/consumer/schemas";
import { handleApiError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { consumerService } from "@/server/services/consumer.service";

export async function GET(request: NextRequest) {
  try {
    const consumer = await requireConsumerContext();
    const { searchParams } = new URL(request.url);
    const parsed = listConsumerOrdersQuerySchema.parse({
      status: searchParams.get("status") ?? undefined,
      q: searchParams.get("q") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      offset: searchParams.get("offset") ?? undefined,
    });

    const data = await consumerService.listOrders(consumer, {
      status: parsed.status,
      q: parsed.q,
      limit: parsed.limit,
      offset: parsed.offset,
    });

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
