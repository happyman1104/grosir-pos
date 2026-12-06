import { NextResponse, type NextRequest } from "next/server";
import { receivePurchaseOrderSchema } from "@/features/procurement/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { purchaseRepository } from "@/server/repositories/purchase.repository";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ poId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { poId } = await context.params;
    const body = await request.json();
    const parsed = receivePurchaseOrderSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const updated = await purchaseRepository.receivePurchaseOrderAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      poId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      updateProductCost: parsed.updateProductCost,
      notes: parsed.notes ?? null,
      ipAddress,
      items: parsed.items,
    });

    return NextResponse.json({
      success: true,
      message: `Penerimaan barang PO ${updated.poNumber} berhasil dicatat ke stok cabang.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
