import { NextResponse, type NextRequest } from "next/server";
import { updateStaffSchema } from "@/features/settings/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { settingsService } from "@/server/services/settings.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ memberId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const { memberId } = await context.params;
    const body = await request.json();
    const parsed = updateStaffSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await settingsService.updateStaff(
      auth,
      memberId,
      parsed,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Data staf "${updated.fullName}" berhasil diperbarui.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
