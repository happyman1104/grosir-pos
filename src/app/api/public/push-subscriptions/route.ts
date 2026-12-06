import { NextResponse, type NextRequest } from "next/server";
import { savePushSubscriptionSchema } from "@/features/o2o/schemas";
import { prisma } from "@/infrastructure/database/prisma";
import { handleApiError } from "@/lib/errors";
import { getVerifiedConsumerContext } from "@/server/auth/consumer-guard";

export async function POST(request: NextRequest) {
  try {
    const consumer = await getVerifiedConsumerContext();
    const body = await request.json();
    const parsed = savePushSubscriptionSchema.parse(body);

    const userAgent = request.headers.get("user-agent")?.slice(0, 255) ?? null;

    const saved = await prisma.pushSubscription.upsert({
      where: { endpoint: parsed.endpoint },
      create: {
        consumerAccountId: consumer?.id ?? null,
        orderNumber: parsed.orderNumber?.trim().toUpperCase() || null,
        endpoint: parsed.endpoint,
        p256dh: parsed.p256dh,
        authKey: parsed.authKey,
        userAgent,
        isActive: true,
      },
      update: {
        ...(consumer ? { consumerAccountId: consumer.id } : {}),
        ...(parsed.orderNumber
          ? { orderNumber: parsed.orderNumber.trim().toUpperCase() }
          : {}),
        p256dh: parsed.p256dh,
        authKey: parsed.authKey,
        userAgent,
        isActive: true,
      },
      select: { id: true, isActive: true },
    });

    return NextResponse.json({
      success: true,
      data: saved,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      endpoint?: string;
    } | null;
    const endpoint = body?.endpoint?.trim();
    if (endpoint) {
      await prisma.pushSubscription.updateMany({
        where: { endpoint },
        data: { isActive: false },
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
