import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import {
  extractClientIp,
  loginAccountLimiter,
  loginEmailLimiter,
  loginIpLimiter,
} from "@/server/auth/rate-limit";
import { authService } from "@/server/services/auth.service";

const loginSchema = z.object({
  email: z.string().email("Format email tidak valid.").max(150),
  password: z
    .string()
    .min(6, "Kata sandi minimal 6 karakter.")
    .max(100, "Kata sandi maksimal 100 karakter."),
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

    const emailKey = parsed.email.toLowerCase().trim();
    const accountKey = `${clientIp}:${emailKey}`;

    const emailStatus = loginEmailLimiter.check(emailKey);
    if (!emailStatus.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan login gagal untuk akun ini. Coba lagi dalam ${formatWaitMinutes(emailStatus.retryAfterSeconds)}.`,
        emailStatus.retryAfterSeconds,
      );
    }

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
      loginEmailLimiter.reset(emailKey);

      return NextResponse.json({
        success: true,
        message: "Login berhasil.",
        data: context,
      });
    } catch (loginError) {
      loginAccountLimiter.consume(accountKey);
      loginEmailLimiter.consume(emailKey);
      loginIpLimiter.consume(clientIp);
      throw loginError;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
