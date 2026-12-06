import { NextResponse, type NextRequest } from "next/server";
import { createPurchaseOrderSchema } from "@/features/procurement/schemas";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { purchaseRepository } from "@/server/repositories/purchase.repository";
import { PURCHASE_ORDER_STATUSES, type PurchaseOrderStatus } from "@/types/enums";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const { searchParams } = new URL(request.url);
    const statusRaw = searchParams.get("status")?.trim().toUpperCase();
    const supplierId = searchParams.get("supplierId")?.trim() || undefined;
    const search = searchParams.get("search") ?? undefined;

    let status: PurchaseOrderStatus | "ALL" = "ALL";
    if (statusRaw && statusRaw !== "ALL") {
      if (!PURCHASE_ORDER_STATUSES.includes(statusRaw as PurchaseOrderStatus)) {
        throw new AppError("Filter status PO tidak valid.", 400);
      }
      status = statusRaw as PurchaseOrderStatus;
    }

    const orders = await purchaseRepository.listByStore({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      status,
      supplierId,
      search,
    });

    return NextResponse.json({
      success: true,
      data: orders,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const body = await request.json();
    const parsed = createPurchaseOrderSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const po = await purchaseRepository.createPurchaseOrderAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      storeCode: auth.store.code,
      supplierId: parsed.supplierId,
      submitImmediately: parsed.submitImmediately,
      discountTotal: parsed.discountTotal,
      taxTotal: parsed.taxTotal,
      notes: parsed.notes ?? null,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
      items: parsed.items,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Dokumen PO ${po.poNumber} berhasil dibuat.`,
        data: po,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
