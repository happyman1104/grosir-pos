import { NextResponse, type NextRequest } from "next/server";
import { createStockTransferSchema } from "@/features/procurement/schemas";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { transferRepository } from "@/server/repositories/transfer.repository";
import { STOCK_TRANSFER_STATUSES, type StockTransferStatus } from "@/types/enums";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const { searchParams } = new URL(request.url);
    const directionRaw = searchParams.get("direction")?.trim().toUpperCase();
    const statusRaw = searchParams.get("status")?.trim().toUpperCase();
    const search = searchParams.get("search") ?? undefined;

    const direction: "ALL" | "OUTGOING" | "INCOMING" =
      directionRaw === "OUTGOING" || directionRaw === "INCOMING"
        ? directionRaw
        : "ALL";

    let status: StockTransferStatus | "ALL" = "ALL";
    if (statusRaw && statusRaw !== "ALL") {
      if (!STOCK_TRANSFER_STATUSES.includes(statusRaw as StockTransferStatus)) {
        throw new AppError("Filter status transfer tidak valid.", 400);
      }
      status = statusRaw as StockTransferStatus;
    }

    const transfers = await transferRepository.listByStore({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      direction,
      status,
      search,
    });

    return NextResponse.json({
      success: true,
      data: transfers,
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
    const parsed = createStockTransferSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const transfer = await transferRepository.dispatchTransferAtomic({
      tenantId: auth.tenant.id,
      sourceStoreId: auth.store.id,
      targetStoreId: parsed.targetStoreId,
      stockPolicy: auth.tenant.stockPolicy,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      notes: parsed.notes ?? null,
      ipAddress,
      items: parsed.items,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Pengiriman stok ${transfer.transferNumber} berhasil dibuat (status: Dalam Perjalanan).`,
        data: transfer,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
