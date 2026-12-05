import { cookies } from "next/headers";
import type { ConsumerSessionPayload } from "@/types/consumer";
import {
  signConsumerSessionToken,
  verifyConsumerSessionToken,
} from "./consumer-jwt";

export const CONSUMER_SESSION_COOKIE_NAME = "grosir_consumer_session";
const CONSUMER_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 hari

export async function setConsumerSessionCookie(
  payload: ConsumerSessionPayload,
): Promise<void> {
  const token = await signConsumerSessionToken(payload);
  const cookieStore = await cookies();

  cookieStore.set(CONSUMER_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CONSUMER_SESSION_MAX_AGE_SECONDS,
  });
}

export async function getConsumerSessionFromCookie(): Promise<ConsumerSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(CONSUMER_SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return verifyConsumerSessionToken(token);
}

export async function clearConsumerSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(CONSUMER_SESSION_COOKIE_NAME);
}
