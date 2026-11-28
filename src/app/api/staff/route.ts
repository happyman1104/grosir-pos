import { NextResponse, type NextRequest } from "next/server";
import { createStaffSchema } from "@/features/settings/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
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

    const body = await request.json();
    const parsed = createStaffSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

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
