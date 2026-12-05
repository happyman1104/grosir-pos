import { NextResponse, type NextRequest } from "next/server";
import { openShiftSchema } from "@/features/shifts/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { shiftService } from "@/server/services/shift.service";
import type { ShiftStatus } from "@/types/shift";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const limitParam = searchParams.get("limit");

    const status: ShiftStatus | undefined =
      statusParam === "OPEN" || statusParam === "CLOSED"
        ? statusParam
        : undefined;
    const limit = limitParam ? Math.min(Number(limitParam) || 50, 100) : 50;

    const data = await shiftService.listShifts(auth, { status, limit });

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
      requireDevice: true,
    });
    const body = await request.json();
    const parsed = openShiftSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const shift = await shiftService.openShift(auth, parsed, ipAddress);

    return NextResponse.json(
      {
        success: true,
        message: `Shift ${shift.shiftNumber} berhasil dibuka.`,
        data: shift,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
