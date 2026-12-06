import { SignJWT, jwtVerify } from "jose";
import type { ConsumerSessionPayload } from "@/types/consumer";

function getConsumerSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SECRET belum dikonfigurasi atau terlalu pendek di file .env",
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Menandatangani JWT sesi pelanggan (O2O) yang terisolasi dari token staf POS via klaim kind="CONSUMER".
 */
export async function signConsumerSessionToken(
  payload: ConsumerSessionPayload,
): Promise<string> {
  return new SignJWT({
    kind: "CONSUMER",
    consumerId: payload.consumerId,
    tv: payload.tokenVersion ?? 1,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getConsumerSecretKey());
}

/**
 * Memverifikasi JWT sesi pelanggan dan menolak token yang bukan berjenis CONSUMER.
 */
export async function verifyConsumerSessionToken(
  token: string,
): Promise<ConsumerSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getConsumerSecretKey());
    if (payload.kind !== "CONSUMER") {
      return null;
    }
    const consumerId =
      typeof payload.consumerId === "string" ? payload.consumerId : null;
    if (!consumerId) {
      return null;
    }
    const tokenVersion =
      typeof payload.tv === "number" &&
      Number.isInteger(payload.tv) &&
      payload.tv >= 1
        ? payload.tv
        : 1;
    return { consumerId, tokenVersion };
  } catch {
    return null;
  }
}
