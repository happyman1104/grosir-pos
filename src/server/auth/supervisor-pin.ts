import { SignJWT, jwtVerify } from "jose";
import {
  SUPERVISOR_PIN_SCOPES,
  type SupervisorPinScope,
} from "@/features/pos/supervisor-policy";
import type { TenantRole } from "@/types/enums";

export interface SupervisorApprovalPayload {
  tenantId: string;
  storeId: string;
  approverUserId: string;
  approverName: string;
  approverRole: Extract<TenantRole, "OWNER" | "ADMIN">;
  scope: SupervisorPinScope;
}

const APPROVAL_TOKEN_KIND = "SUPERVISOR_APPROVAL";
export const SUPERVISOR_APPROVAL_TTL_SECONDS = 120;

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
    };
  } catch {
    return null;
  }
}
