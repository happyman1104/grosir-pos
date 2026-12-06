import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/infrastructure/database/prisma";
import { nowUtc } from "@/lib/date";
import { AppError, handleApiError, NotFoundError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { deliveryProofStorage } from "@/server/storage/image-storage";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER", "STOCK_KEEPER"],
    });
    const { orderId } = await context.params;

    const order = await prisma.onlineOrder.findFirst({
      where: {
        id: orderId,
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
      },
      select: { id: true, orderNumber: true, status: true },
    });

    if (!order) {
      throw new NotFoundError("Pesanan online tidak ditemukan.");
    }

    if (order.status === "CANCELLED") {
      throw new AppError(
        "Tidak dapat mengunggah bukti serah terima untuk pesanan yang sudah dibatalkan.",
        400,
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("File foto bukti serah terima wajib diunggah.", 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await deliveryProofStorage.saveDeliveryProof({
      tenantId: auth.tenant.id,
      buffer,
    });

    const now = nowUtc();
    const ipAddress = extractClientIpOrNull(request.headers);

    await prisma.$transaction(async (tx) => {
      await tx.onlineOrder.update({
        where: { id: order.id },
        data: {
          deliveryProofUrl: saved.url,
          deliveryProofAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: auth.tenant.id,
          storeId: auth.store.id,
          actorUserId: auth.user.id,
          deviceId: auth.device?.id ?? null,
          action: "ONLINE_ORDER_DELIVERY_PROOF_UPLOADED",
          entityType: "ONLINE_ORDER",
          entityId: order.id,
          metadata: JSON.stringify({
            orderNumber: order.orderNumber,
            deliveryProofUrl: saved.url,
          }),
          ipAddress,
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: "Foto bukti serah terima berhasil disimpan.",
      data: {
        deliveryProofUrl: saved.url,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
