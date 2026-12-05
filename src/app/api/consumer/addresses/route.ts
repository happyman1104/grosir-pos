import { NextResponse, type NextRequest } from "next/server";
import { saveConsumerAddressSchema } from "@/features/consumer/schemas";
import { handleApiError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { consumerService } from "@/server/services/consumer.service";

export async function GET() {
  try {
    const consumer = await requireConsumerContext();
    const addresses = await consumerService.listAddresses(consumer);
    return NextResponse.json({
      success: true,
      data: addresses,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const consumer = await requireConsumerContext();
    const body = await request.json();
    const parsed = saveConsumerAddressSchema.parse(body);
    const created = await consumerService.createAddress(consumer, parsed);

    return NextResponse.json(
      {
        success: true,
        message: "Alamat pengiriman baru berhasil disimpan.",
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
