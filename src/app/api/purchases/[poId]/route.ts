import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { purchaseRepository } from "@/server/repositories/purchase.repository";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ poId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { poId } = await context.params;

    const po = await purchaseRepository.findById({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      poId,
    });

    if (!po) {
      throw new NotFoundError("Dokumen Purchase Order (PO) tidak ditemukan.");
    }

    return NextResponse.json({
      success: true,
      data: po,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
