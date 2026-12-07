import { prisma } from "@/infrastructure/database/prisma";
import { UnauthorizedError } from "@/lib/errors";
import { getConsumerSessionFromCookie } from "@/server/auth/consumer-cookies";
import type {
  ConsumerAddressDTO,
  VerifiedConsumerContext,
} from "@/types/consumer";

export async function getVerifiedConsumerContext(): Promise<VerifiedConsumerContext | null> {
  const session = await getConsumerSessionFromCookie();
  if (!session) {
    return null;
  }

  const consumer = await prisma.consumerAccount.findUnique({
    where: { id: session.consumerId },
    include: {
      addresses: {
        orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      },
    },
  });

  if (!consumer || !consumer.isActive) {
    return null;
  }

  if ((session.tokenVersion ?? 1) !== consumer.tokenVersion) {
    return null;
  }

  const activeOrdersCount = await prisma.onlineOrder.count({
    where: {
      consumerAccountId: consumer.id,
      status: { notIn: ["COMPLETED", "CANCELLED"] },
    },
  });

  const addresses: ConsumerAddressDTO[] = consumer.addresses.map((addr) => ({
    id: addr.id,
    label: addr.label,
    recipientName: addr.recipientName,
    recipientPhone: addr.recipientPhone,
    fullAddress: addr.fullAddress,
    latitude: addr.latitude ? addr.latitude.toFixed(7) : null,
    longitude: addr.longitude ? addr.longitude.toFixed(7) : null,
    notes: addr.notes,
    isDefault: addr.isDefault,
    createdAt: addr.createdAt.toISOString(),
    updatedAt: addr.updatedAt.toISOString(),
  }));

  return {
    id: consumer.id,
    phone: consumer.phone,
    fullName: consumer.fullName,
    email: consumer.email,
    activeOrdersCount,
    addresses,
  };
}

export async function requireConsumerContext(): Promise<VerifiedConsumerContext> {
  const ctx = await getVerifiedConsumerContext();
  if (!ctx) {
    throw new UnauthorizedError(
      "Silakan masuk dengan akun pelanggan terlebih dahulu.",
    );
  }
  return ctx;
}
