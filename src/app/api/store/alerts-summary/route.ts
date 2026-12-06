import { NextResponse } from "next/server";
import { prisma } from "@/infrastructure/database/prisma";
import { handleApiError } from "@/lib/errors";
import { requireLightweightStoreAuth } from "@/server/auth/guard";
import { chatRepository } from "@/server/repositories/chat.repository";

/**
 * Endpoint gabungan super ringan untuk badge notifikasi sidebar (pesanan online baru
 * dan pesan chat pelanggan belum dibaca). Menggantikan 2 polling terpisah menjadi 1
 * request dengan query indeks murni.
 */
export async function GET() {
  try {
    const auth = await requireLightweightStoreAuth();

    const [newOnlineOrderCount, unreadChatCount] = await Promise.all([
      prisma.onlineOrder.count({
        where: {
          tenantId: auth.tenantId,
          storeId: auth.storeId,
          status: "NEW",
        },
      }),
      chatRepository.getStoreUnreadSummary({
        tenantId: auth.tenantId,
        storeId: auth.storeId,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          newOnlineOrderCount,
          unreadChatCount,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
