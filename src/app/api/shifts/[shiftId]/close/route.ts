import { NextResponse, type NextRequest } from "next/server";
import { closeShiftSchema } from "@/features/shifts/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { shiftService } from "@/server/services/shift.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ shiftId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { shiftId } = await context.params;
    const body = await request.json();
    const parsed = closeShiftSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const closed = await shiftService.closeShift(
      auth,
      shiftId,
      parsed,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Shift ${closed.shiftNumber} berhasil ditutup dan direkonsiliasi.`,
      data: closed,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
