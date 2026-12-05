import bcrypt from "bcryptjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SUPERVISOR_PIN_SCOPES } from "@/features/pos/supervisor-policy";
import { prisma } from "@/infrastructure/database/prisma";
import {
  handleApiError,
  TooManyRequestsError,
  UnauthorizedError,
} from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import {
  extractClientIpOrNull,
  supervisorPinLimiter,
} from "@/server/auth/rate-limit";
import {
  signSupervisorApprovalToken,
  SUPERVISOR_APPROVAL_TTL_SECONDS,
} from "@/server/auth/supervisor-pin";
import { authRepository } from "@/server/repositories/auth.repository";

const verifyPinSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "PIN Supervisor harus berupa 6 digit angka."),
  scope: z.enum(SUPERVISOR_PIN_SCOPES),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });

    const limiterKey = `${auth.tenant.id}:${auth.user.id}`;
    const status = supervisorPinLimiter.check(limiterKey);
    if (!status.allowed) {
      throw new TooManyRequestsError(
        `Terlalu banyak percobaan PIN Supervisor gagal. Coba lagi dalam ${Math.ceil(status.retryAfterSeconds / 60)} menit.`,
        status.retryAfterSeconds,
      );
    }

    const body = await request.json();
    const parsed = verifyPinSchema.parse(body);

    const supervisors = await prisma.tenantMember.findMany({
      where: {
        tenantId: auth.tenant.id,
        role: { in: ["OWNER", "ADMIN"] },
        isActive: true,
        pinHash: { not: null },
        user: { isActive: true },
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
    });

    if (supervisors.length === 0) {
      throw new UnauthorizedError(
        "Belum ada OWNER/ADMIN yang mengatur PIN Supervisor 6 digit di menu Pengaturan.",
      );
    }

    let matchedSupervisor: (typeof supervisors)[number] | null = null;
    for (const sup of supervisors) {
      if (sup.pinHash && (await bcrypt.compare(parsed.pin, sup.pinHash))) {
        matchedSupervisor = sup;
        break;
      }
    }

    if (!matchedSupervisor) {
      supervisorPinLimiter.consume(limiterKey);
      throw new UnauthorizedError("PIN Supervisor tidak valid.");
    }

    supervisorPinLimiter.reset(limiterKey);

    const approverRole = matchedSupervisor.role as "OWNER" | "ADMIN";
    const approvalToken = await signSupervisorApprovalToken({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      approverUserId: matchedSupervisor.user.id,
      approverName: matchedSupervisor.user.fullName,
      approverRole,
      scope: parsed.scope,
    });

    const ipAddress = extractClientIpOrNull(request.headers);
    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      action: "SUPERVISOR_PIN_VERIFIED",
      entityType: "TENANT_MEMBER",
      entityId: matchedSupervisor.id,
      metadata: {
        scope: parsed.scope,
        approverUserId: matchedSupervisor.user.id,
        approverName: matchedSupervisor.user.fullName,
        approverRole,
      },
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: `Otorisasi disetujui oleh ${matchedSupervisor.user.fullName} (${approverRole}).`,
      data: {
        approvalToken,
        approverName: matchedSupervisor.user.fullName,
        approverRole,
        scope: parsed.scope,
        expiresInSeconds: SUPERVISOR_APPROVAL_TTL_SECONDS,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
