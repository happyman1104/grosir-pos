import { NextResponse, type NextRequest } from "next/server";
import { updateChatThreadStatusSchema } from "@/features/chat/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { chatRepository } from "@/server/repositories/chat.repository";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ threadId: string }> },
) {
  try {
    const auth = await requireAuthContext();
    const { threadId } = await context.params;
    const body = await request.json();
    const parsed = updateChatThreadStatusSchema.parse(body);

    const updated = await chatRepository.updateStoreThreadStatus({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      threadId,
      status: parsed.status,
    });

    return NextResponse.json({
      success: true,
      message:
        parsed.status === "RESOLVED"
          ? "Percakapan ditandai selesai."
          : "Percakapan dibuka kembali.",
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
