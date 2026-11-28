import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { authService } from "@/server/services/auth.service";

const loginSchema = z.object({
  email: z.string().email("Format email tidak valid."),
  password: z.string().min(6, "Kata sandi minimal 6 karakter."),
  preferredTenantId: z.string().uuid().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const context = await authService.login({
      email: parsed.email,
      password: parsed.password,
      preferredTenantId: parsed.preferredTenantId,
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: "Login berhasil.",
      data: context,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
