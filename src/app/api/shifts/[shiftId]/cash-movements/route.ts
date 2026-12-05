import { NextResponse, type NextRequest } from "next/server";
import { addShiftCashMovementSchema } from "@/features/shifts/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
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
    const parsed = addShiftCashMovementSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await shiftService.addCashMovement(
      auth,
      shiftId,
      parsed,
      ipAddress,
    );

    return NextResponse.json(
      {
        success: true,
        message:
          parsed.movementType === "CASH_IN"
            ? "Kas masuk berhasil dicatat ke laci shift."
            : "Kas keluar operasional berhasil dicatat.",
        data: updated,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
