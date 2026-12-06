import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { chatRepository } from "@/server/repositories/chat.repository";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const auth = await requireAuthContext();
    const { orderId } = await context.params;

    const thread = await chatRepository.getOrCreateStoreOrderThread({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      orderId,
    });

    return NextResponse.json({ success: true, data: thread });
  } catch (error) {
    return handleApiError(error);
  }
}
