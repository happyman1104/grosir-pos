import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { shiftService } from "@/server/services/shift.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ shiftId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { shiftId } = await context.params;

    const shift = await shiftService.getShiftDetail(auth, shiftId);

    return NextResponse.json({
      success: true,
      data: shift,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
