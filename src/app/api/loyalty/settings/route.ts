import { NextResponse, type NextRequest } from "next/server";
import { updateLoyaltySettingsSchema } from "@/features/loyalty/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";

export async function GET() {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const config = await loyaltyRepository.getLoyaltyConfig(auth.tenant.id);
    return NextResponse.json({ success: true, data: config });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const body = await request.json();
    const parsed = updateLoyaltySettingsSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await loyaltyRepository.updateLoyaltyConfig({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
      input: parsed,
    });

    return NextResponse.json({
      success: true,
      message: "Pengaturan Poin Member berhasil disimpan.",
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
