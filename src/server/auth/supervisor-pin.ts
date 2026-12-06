import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { SignJWT, jwtVerify } from "jose";
import {
  SUPERVISOR_PIN_SCOPES,
  type SupervisorPinScope,
} from "@/features/pos/supervisor-policy";
import { prisma } from "@/infrastructure/database/prisma";
import type { TenantRole } from "@/types/enums";

export interface SupervisorApprovalPayload {
  tenantId: string;
  storeId: string;
  approverUserId: string;
  approverName: string;
  approverRole: Extract<TenantRole, "OWNER" | "ADMIN">;
  scope: SupervisorPinScope;
  jti?: string;
  expiresAt?: Date;
}

const APPROVAL_TOKEN_KIND = "SUPERVISOR_APPROVAL";
export const SUPERVISOR_APPROVAL_TTL_SECONDS = 120;
export const SUPERVISOR_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

let lastSupervisorCleanupAt = 0;

/**
 * Mengatur throttle pembersihan token kadaluarsa agar tidak memicu lock contention
 * pada tabel used_supervisor_tokens saat banyak kasir aktif bersamaan.
 */
export function shouldRunSupervisorTokenCleanup(nowMs = Date.now()): boolean {
  if (nowMs - lastSupervisorCleanupAt < SUPERVISOR_CLEANUP_INTERVAL_MS) {
    return false;
  }
  lastSupervisorCleanupAt = nowMs;
  return true;
}

export function resetSupervisorCleanupThrottleForTests(): void {
  lastSupervisorCleanupAt = 0;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SECRET belum dikonfigurasi atau terlalu pendek di file .env",
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSupervisorApprovalToken(
  payload: SupervisorApprovalPayload,
): Promise<string> {
  const jti = payload.jti ?? randomUUID();

  return new SignJWT({
    kind: APPROVAL_TOKEN_KIND,
    tenantId: payload.tenantId,
    storeId: payload.storeId,
    approverUserId: payload.approverUserId,
    approverName: payload.approverName,
    approverRole: payload.approverRole,
    scope: payload.scope,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${SUPERVISOR_APPROVAL_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySupervisorApprovalToken(
  token: string,
  expected: {
    tenantId: string;
    storeId: string;
    scope: SupervisorPinScope;
  },
): Promise<SupervisorApprovalPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (payload.kind !== APPROVAL_TOKEN_KIND) return null;

    const jti = typeof payload.jti === "string" && payload.jti.trim() ? payload.jti.trim() : null;
    const exp = typeof payload.exp === "number" ? payload.exp : null;
    const tenantId =
      typeof payload.tenantId === "string" ? payload.tenantId : null;
    const storeId =
      typeof payload.storeId === "string" ? payload.storeId : null;
    const approverUserId =
      typeof payload.approverUserId === "string"
        ? payload.approverUserId
        : null;
    const approverName =
      typeof payload.approverName === "string" ? payload.approverName : null;
    const approverRole =
      payload.approverRole === "OWNER" || payload.approverRole === "ADMIN"
        ? payload.approverRole
        : null;
    const scope =
      typeof payload.scope === "string" &&
      SUPERVISOR_PIN_SCOPES.includes(payload.scope as SupervisorPinScope)
        ? (payload.scope as SupervisorPinScope)
        : null;

    if (
      !jti ||
      !exp ||
      !tenantId ||
      !storeId ||
      !approverUserId ||
      !approverName ||
      !approverRole ||
      !scope
    ) {
      return null;
    }

    if (
      tenantId !== expected.tenantId ||
      storeId !== expected.storeId ||
      scope !== expected.scope
    ) {
      return null;
    }

    return {
      tenantId,
      storeId,
      approverUserId,
      approverName,
      approverRole,
      scope,
      jti,
      expiresAt: new Date(exp * 1000),
    };
  } catch {
    return null;
  }
}

/**
 * Memverifikasi sekaligus menandai token persetujuan PIN Supervisor sebagai sudah dipakai (sekali pakai / one-time jti)
 * di database agar token tidak dapat digunakan ulang dalam jendela 2 menit.
 */
export async function consumeSupervisorApprovalToken(
  token: string,
  expected: {
    tenantId: string;
    storeId: string;
    scope: SupervisorPinScope;
  },
): Promise<SupervisorApprovalPayload | null> {
  const verified = await verifySupervisorApprovalToken(token, expected);
  if (!verified || !verified.jti || !verified.expiresAt) {
    return null;
  }

  try {
    await prisma.usedSupervisorToken.create({
      data: {
        jti: verified.jti,
        tenantId: verified.tenantId,
        scope: verified.scope,
        approverUserId: verified.approverUserId,
        expiresAt: verified.expiresAt,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      // Token dengan jti ini sudah pernah digunakan sebelumnya
      return null;
    }
    throw error;
  }

  // Pembersihan ringan terjadwal (maks 1x per 5 menit) untuk token yang sudah kedaluwarsa
  if (shouldRunSupervisorTokenCleanup()) {
    void prisma.usedSupervisorToken
      .deleteMany({
        where: { expiresAt: { lt: new Date() } },
      })
      .catch(() => {});
  }

  return verified;
}
