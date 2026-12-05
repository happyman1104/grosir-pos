import { NextResponse, type NextRequest } from "next/server";
import { updateConsumerProfileSchema } from "@/features/consumer/schemas";
import { handleApiError } from "@/lib/errors";
import { requireConsumerContext } from "@/server/auth/consumer-guard";
import { consumerService } from "@/server/services/consumer.service";

export async function GET() {
  try {
    const consumer = await requireConsumerContext();
    return NextResponse.json({
      success: true,
      data: consumer,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const consumer = await requireConsumerContext();
    const body = await request.json();
    const parsed = updateConsumerProfileSchema.parse(body);
    const updated = await consumerService.updateProfile(consumer, parsed);

    return NextResponse.json({
      success: true,
      message: "Profil akun pembeli berhasil diperbarui.",
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
