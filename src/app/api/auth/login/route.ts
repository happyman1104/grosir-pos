import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import {
  extractClientIp,
  loginAccountLimiter,
  loginIpLimiter,
} from "@/server/auth/rate-limit";
import { authService } from "@/server/services/auth.service";

const loginSchema = z.object({
  email: z.string().email("Format email tidak valid."),
  password: z.string().min(6, "Kata sandi minimal 6 karakter."),
  preferredTenantId: z.string().uuid().optional(),
});

function formatWaitMinutes(seconds: number): string {
  if (seconds < 60) return `${seconds} detik`;
  return `${Math.ceil(seconds / 60)} menit`;
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = extractClientIp(request.headers);
    const ipStatus = loginIpLimiter.check(clientIp);
    if (!ipStatus.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan login dari perangkat ini. Coba lagi dalam ${formatWaitMinutes(ipStatus.retryAfterSeconds)}.`,
        ipStatus.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const accountKey = `${clientIp}:${parsed.email.toLowerCase().trim()}`;
    const accountStatus = loginAccountLimiter.check(accountKey);
    if (!accountStatus.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan login gagal untuk akun ini. Coba lagi dalam ${formatWaitMinutes(accountStatus.retryAfterSeconds)}.`,
        accountStatus.retryAfterSeconds,
      );
    }

    const ipAddress = clientIp === "unknown" ? null : clientIp;

    try {
      const context = await authService.login({
        email: parsed.email,
        password: parsed.password,
        preferredTenantId: parsed.preferredTenantId,
        ipAddress,
      });

      loginAccountLimiter.reset(accountKey);

      return NextResponse.json({
        success: true,
        message: "Login berhasil.",
        data: context,
      });
    } catch (loginError) {
      loginAccountLimiter.consume(accountKey);
      loginIpLimiter.consume(clientIp);
      throw loginError;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
