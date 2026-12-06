import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { transferRepository } from "@/server/repositories/transfer.repository";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ transferId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { transferId } = await context.params;

    const transfer = await transferRepository.findByIdForStore({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      transferId,
      isManager: auth.role === "OWNER" || auth.role === "ADMIN",
    });

    if (!transfer) {
      throw new NotFoundError("Dokumen transfer stok tidak ditemukan.");
    }

    return NextResponse.json({
      success: true,
      data: transfer,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
