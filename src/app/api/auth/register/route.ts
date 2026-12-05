import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, TooManyRequestsError } from "@/lib/errors";
import { extractClientIp, registerIpLimiter } from "@/server/auth/rate-limit";
import { authService } from "@/server/services/auth.service";
import { BUSINESS_TYPES } from "@/types/enums";

const registerSchema = z.object({
  tenantName: z.string().min(3, "Nama toko minimal 3 karakter.").max(150),
  tenantSlug: z
    .string()
    .min(3, "Kode toko minimal 3 karakter.")
    .max(50)
    .regex(
      /^[a-z0-9-]+$/,
      "Kode toko hanya boleh huruf kecil, angka, dan tanda hubung (-).",
    ),
  businessType: z.enum(BUSINESS_TYPES),
  storeCode: z
    .string()
    .min(2, "Kode outlet minimal 2 karakter.")
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, "Kode outlet hanya boleh huruf dan angka."),
  storeName: z.string().min(3, "Nama outlet minimal 3 karakter.").max(150),
  ownerFullName: z.string().min(2, "Nama pemilik minimal 2 karakter.").max(150),
  ownerEmail: z.string().email("Format email tidak valid.").max(150),
  ownerPhone: z.string().max(30).optional(),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(100, "Kata sandi maksimal 100 karakter."),
});

export async function POST(request: NextRequest) {
  try {
    const clientIp = extractClientIp(request.headers);
    const rateStatus = registerIpLimiter.consume(clientIp);
    if (!rateStatus.allowed) {
      const minutes = Math.ceil(rateStatus.retryAfterSeconds / 60);
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan pendaftaran toko. Coba lagi dalam ${minutes} menit.`,
        rateStatus.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = registerSchema.parse(body);

    const ipAddress = clientIp === "unknown" ? null : clientIp;

    const context = await authService.registerOwner({
      ...parsed,
      ipAddress,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Pendaftaran toko dan akun pemilik berhasil.",
        data: context,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
