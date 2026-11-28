import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { authService } from "@/server/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    await authService.logout(ipAddress);

    return NextResponse.json({
      success: true,
      message: "Logout berhasil.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
