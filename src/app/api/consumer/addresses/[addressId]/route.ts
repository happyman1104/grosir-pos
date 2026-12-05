import { NextResponse, type NextRequest } from "next/server";
import { saveConsumerAddressSchema } from "@/features/consumer/schemas";
import { handleApiError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { consumerService } from "@/server/services/consumer.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ addressId: string }> },
) {
  try {
    const consumer = await requireConsumerContext();
    const { addressId } = await context.params;
    const body = await request.json();
    const parsed = saveConsumerAddressSchema.parse(body);

    const updated = await consumerService.updateAddress(
      consumer,
      addressId,
      parsed,
    );

    return NextResponse.json({
      success: true,
      message: "Alamat pengiriman berhasil diperbarui.",
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ addressId: string }> },
) {
  try {
    const consumer = await requireConsumerContext();
    const { addressId } = await context.params;

    await consumerService.deleteAddress(consumer, addressId);

    return NextResponse.json({
      success: true,
      message: "Alamat pengiriman berhasil dihapus.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
