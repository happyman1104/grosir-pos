import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { getVerifiedAuthContext } from "@/server/auth/guard";
import { paymentRepository } from "@/server/repositories/payment.repository";

function isValidCronSecret(provided: string | null): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Endpoint pembersihan pesanan digital yang melewati batas waktu bayar (auto-expire).
 * Dapat dipanggil oleh cron terjadwal (header x-cron-secret) atau OWNER/ADMIN.
 */
export async function POST(request: NextRequest) {
  try {
    const cronHeader = request.headers.get("x-cron-secret");
    const hasCronAuth = isValidCronSecret(cronHeader);

    if (!hasCronAuth) {
      const auth = await getVerifiedAuthContext();
      if (!auth || (auth.role !== "OWNER" && auth.role !== "ADMIN")) {
        throw new ForbiddenError(
          "Akses ditolak. Gunakan header x-cron-secret yang valid atau sesi OWNER/ADMIN.",
        );
      }
    }

    const result = await paymentRepository.expireOverdueOrdersBatch({
      limit: 50,
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
