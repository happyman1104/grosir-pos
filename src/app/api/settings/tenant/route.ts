import { NextResponse, type NextRequest } from "next/server";
import { updateTenantSettingsSchema } from "@/features/settings/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { settingsService } from "@/server/services/settings.service";

export async function GET() {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const profile = await settingsService.getTenantProfile(auth);

    return NextResponse.json({
      success: true,
      data: profile,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER"],
    });

    const body = await request.json();
    const parsed = updateTenantSettingsSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await settingsService.updateTenantProfile(
      auth,
      parsed,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: "Profil dan kebijakan toko berhasil diperbarui.",
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
