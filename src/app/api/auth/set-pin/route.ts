import bcrypt from "bcryptjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/infrastructure/database/prisma";
import {
  AppError,
  handleApiError,
  TooManyRequestsError,
  UnauthorizedError,
} from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  changePasswordLimiter,
  extractClientIpOrNull,
} from "@/server/auth/rate-limit";
import { authRepository } from "@/server/repositories/auth.repository";

const setPinSchema = z.object({
  currentPassword: z
    .string()
    .min(6, "Kata sandi saat ini wajib diisi.")
    .max(100),
  pin: z
    .union([
      z.string().trim().regex(/^\d{6}$/, "PIN Supervisor harus 6 digit angka."),
      z.literal(""),
      z.null(),
    ])
    .optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const rate = changePasswordLimiter.consume(`pin:${auth.user.id}`);
    if (!rate.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak percobaan pengaturan PIN. Coba lagi beberapa menit lagi.",
        rate.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = setPinSchema.parse(body);

    const user = await authRepository.findUserById(auth.user.id);
    if (!user || !user.isActive) {
      throw new UnauthorizedError("Akun pengguna tidak valid atau nonaktif.");
    }

    const isPasswordValid = await bcrypt.compare(
      parsed.currentPassword,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new AppError(
        "Kata sandi saat ini tidak sesuai.",
        400,
        "INVALID_CURRENT_PASSWORD",
      );
    }

    const cleanPin = parsed.pin?.trim() || null;
    const nextPinHash = cleanPin ? await bcrypt.hash(cleanPin, 10) : null;

    const updated = await prisma.tenantMember.update({
      where: {
        tenantId_userId: {
          tenantId: auth.tenant.id,
          userId: auth.user.id,
        },
      },
      data: {
        pinHash: nextPinHash,
      },
      select: { id: true },
    });

    changePasswordLimiter.reset(`pin:${auth.user.id}`);

    const ipAddress = extractClientIpOrNull(request.headers);
    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      action: cleanPin ? "SUPERVISOR_PIN_UPDATED" : "SUPERVISOR_PIN_CLEARED",
      entityType: "TENANT_MEMBER",
      entityId: updated.id,
      metadata: {
        selfService: true,
        hasPin: Boolean(cleanPin),
      },
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: cleanPin
        ? "PIN Supervisor 6 digit Anda berhasil disimpan."
        : "PIN Supervisor Anda berhasil dinonaktifkan.",
      data: {
        hasSupervisorPin: Boolean(cleanPin),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
