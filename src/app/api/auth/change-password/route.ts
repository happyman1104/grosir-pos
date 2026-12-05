import { NextResponse, type NextRequest } from "next/server";
import { changePasswordSchema } from "@/features/auth/schemas";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  changePasswordLimiter,
  extractClientIpOrNull,
} from "@/server/auth/rate-limit";
import { authService } from "@/server/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext();

    const rate = changePasswordLimiter.consume(auth.user.id);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak percobaan ubah kata sandi. Coba lagi beberapa menit lagi.",
        rate.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = changePasswordSchema.parse(body);
    const ipAddress = extractClientIpOrNull(request.headers);

    await authService.changePassword(
      auth,
      {
        currentPassword: parsed.currentPassword,
        newPassword: parsed.newPassword,
      },
      ipAddress,
    );

    changePasswordLimiter.reset(auth.user.id);

    return NextResponse.json({
      success: true,
      message: "Kata sandi Anda berhasil diperbarui.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
