import { NextResponse, type NextRequest } from "next/server";
import { submitOrderReviewSchema } from "@/features/o2o/schemas";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime } from "@/lib/date";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  handleApiError,
  NotFoundError,
} from "@/lib/errors";
import { getVerifiedConsumerContext } from "@/server/auth/consumer-guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { isOrderPublicTokenValid } from "@/server/repositories/chat.repository";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    const { orderNumber } = await context.params;
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("t");

    const consumer = await getVerifiedConsumerContext();
    const body = await request.json();
    const parsed = submitOrderReviewSchema.parse(body);

    const order = await prisma.onlineOrder.findUnique({
      where: { orderNumber: orderNumber.trim().toUpperCase() },
      include: { review: true },
    });

    if (!order) {
      throw new NotFoundError("Pesanan tidak ditemukan.");
    }

    const hasValidToken = isOrderPublicTokenValid(order.publicToken, token);
    const isOwnerConsumer = Boolean(
      consumer && order.consumerAccountId === consumer.id,
    );

    if (!hasValidToken && !isOwnerConsumer) {
      throw new ForbiddenError(
        "Anda tidak memiliki izin untuk mengulas pesanan ini.",
      );
    }

    if (order.status !== "COMPLETED") {
      throw new AppError(
        "Ulasan hanya dapat dikirim setelah pesanan berstatus Selesai.",
        400,
      );
    }

    if (order.review) {
      throw new ConflictError("Pesanan ini sudah pernah Anda ulas sebelumnya.");
    }

    const ipAddress = extractClientIpOrNull(request.headers);
    const created = await prisma.$transaction(async (tx) => {
      const review = await tx.orderReview.create({
        data: {
          tenantId: order.tenantId,
          storeId: order.storeId,
          onlineOrderId: order.id,
          consumerAccountId: consumer?.id ?? order.consumerAccountId ?? null,
          reviewerName: order.customerName,
          rating: parsed.rating,
          comment: parsed.comment?.trim() || null,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: order.tenantId,
          storeId: order.storeId,
          action: "ONLINE_ORDER_REVIEWED",
          entityType: "ORDER_REVIEW",
          entityId: review.id,
          metadata: JSON.stringify({
            orderNumber: order.orderNumber,
            rating: review.rating,
          }),
          ipAddress,
        },
      });

      return review;
    });

    return NextResponse.json(
      {
        success: true,
        message: "Terima kasih atas penilaian dan ulasan Anda.",
        data: {
          id: created.id,
          rating: created.rating,
          comment: created.comment,
          reviewerName: created.reviewerName,
          createdAt: created.createdAt.toISOString(),
          createdAtJakarta: formatJakartaDateTime(created.createdAt),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
