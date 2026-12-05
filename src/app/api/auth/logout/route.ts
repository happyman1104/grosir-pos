import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { authService } from "@/server/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    const ipAddress = extractClientIpOrNull(request.headers);

    await authService.logout(ipAddress);

    return NextResponse.json({
      success: true,
      message: "Logout berhasil.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
