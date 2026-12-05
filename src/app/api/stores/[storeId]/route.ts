import { NextResponse, type NextRequest } from "next/server";
import { updateStoreSchema } from "@/features/settings/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { settingsService } from "@/server/services/settings.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ storeId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const { storeId } = await context.params;
    const body = await request.json();
    const parsed = updateStoreSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await settingsService.updateStore(
      auth,
      storeId,
      parsed,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Data cabang [${updated.code}] ${updated.name} berhasil diperbarui.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
