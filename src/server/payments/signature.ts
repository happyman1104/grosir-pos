import { createHash, timingSafeEqual } from "node:crypto";

export interface MidtransSignatureParams {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
}

/**
 * Menghitung SHA-512 signature_key sesuai spesifikasi resmi Midtrans Core API:
 * SHA512(order_id + status_code + gross_amount + server_key)
 */
export function computeMidtransSignatureKey(
  params: MidtransSignatureParams,
): string {
  const raw = `${params.orderId}${params.statusCode}${params.grossAmount}${params.serverKey}`;
  return createHash("sha512").update(raw, "utf8").digest("hex");
}

/**
 * Memverifikasi signature_key secara constant-time untuk mencegah timing attack.
 */
export function verifyMidtransSignatureKey(
  params: MidtransSignatureParams & { providedSignature: string | null | undefined },
): boolean {
  const provided = params.providedSignature?.trim().toLowerCase() ?? "";
  if (!provided || !params.serverKey) {
    return false;
  }

  const expected = computeMidtransSignatureKey(params).toLowerCase();
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) {
    return false;
  }

  return timingSafeEqual(a, b);
}

/**
 * Mengembalikan kunci penandatanganan webhook aktif sesuai provider pembayaran.
 * Pada mode MIDTRANS memakai MIDTRANS_SERVER_KEY; pada mode MOCK memakai AUTH_SECRET.
 */
export function getActivePaymentSigningKey(provider: "MOCK" | "MIDTRANS"): string {
  if (provider === "MIDTRANS") {
    return process.env.MIDTRANS_SERVER_KEY?.trim() ?? "";
  }
  return (
    process.env.MIDTRANS_SERVER_KEY?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    ""
  );
}
