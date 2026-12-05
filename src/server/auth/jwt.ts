import { SignJWT, jwtVerify } from "jose";
import type { SessionPayload } from "@/types/auth";
import { TENANT_ROLES, type TenantRole } from "@/types/enums";

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SECRET belum dikonfigurasi atau terlalu pendek di file .env",
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  payload: SessionPayload,
): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    tenantId: payload.tenantId,
    storeId: payload.storeId,
    deviceId: payload.deviceId,
    role: payload.role,
    tv: payload.tokenVersion ?? 1,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());

    const userId = typeof payload.userId === "string" ? payload.userId : null;
    const tenantId =
      typeof payload.tenantId === "string" ? payload.tenantId : null;
    const storeId =
      typeof payload.storeId === "string" ? payload.storeId : null;
    const deviceId =
      typeof payload.deviceId === "string" ? payload.deviceId : null;
    const role = typeof payload.role === "string" ? payload.role : null;
    const tokenVersion =
      typeof payload.tv === "number" &&
      Number.isInteger(payload.tv) &&
      payload.tv >= 1
        ? payload.tv
        : 1;

    if (
      !userId ||
      !tenantId ||
      !storeId ||
      !role ||
      !TENANT_ROLES.includes(role as TenantRole)
    ) {
      return null;
    }

    return {
      userId,
      tenantId,
      storeId,
      deviceId,
      role: role as TenantRole,
      tokenVersion,
    };
  } catch {
    return null;
  }
}
