import { NextResponse, type NextRequest } from "next/server";
import { CHAT_THREAD_STATUSES } from "@/features/chat/schemas";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { chatRepository } from "@/server/repositories/chat.repository";
import type { ChatThreadStatus } from "@/types/chat";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext();
    const { searchParams } = new URL(request.url);
    const summaryOnly = searchParams.get("summaryOnly") === "true";
    if (summaryOnly) {
      const totalUnread = await chatRepository.getStoreUnreadSummary({
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
      });
      return NextResponse.json({
        success: true,
        data: { totalUnread },
      });
    }

    const statusRaw = searchParams.get("status")?.trim().toUpperCase();
    const search = searchParams.get("search") ?? undefined;

    let status: ChatThreadStatus | "ALL" = "ALL";
    if (statusRaw && statusRaw !== "ALL") {
      if (!CHAT_THREAD_STATUSES.includes(statusRaw as ChatThreadStatus)) {
        throw new AppError("Filter status chat tidak valid.", 400);
      }
      status = statusRaw as ChatThreadStatus;
    }

    const data = await chatRepository.listStoreThreads({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      status,
      search,
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}
