import { NextResponse, type NextRequest } from "next/server";
import { createStaffSchema } from "@/features/settings/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  extractClientIpOrNull,
  staffCreateLimiter,
} from "@/server/auth/rate-limit";
import { settingsService } from "@/server/services/settings.service";

export async function GET() {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const staff = await settingsService.listStaff(auth);

    return NextResponse.json({
      success: true,
      data: staff,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const rate = staffCreateLimiter.consume(auth.tenant.id);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak permintaan pembuatan akun staf. Coba lagi beberapa menit lagi.",
        rate.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = createStaffSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const created = await settingsService.createStaff(auth, parsed, ipAddress);

    return NextResponse.json(
      {
        success: true,
        message: `Akun staf "${created.fullName}" (${created.role}) berhasil dibuat.`,
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
