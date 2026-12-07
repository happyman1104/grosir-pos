import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import { nowUtc } from "@/lib/date";
import { AppError, NotFoundError } from "@/lib/errors";
import {
  ONLINE_ORDER_INCLUDE,
  serializeOnlineOrder,
} from "@/server/repositories/o2o.repository";
import type {
  ConsumerAddressDTO,
  ConsumerOrderFilter,
  ConsumerProfileDTO,
} from "@/types/consumer";
import type { OnlineOrderDTO } from "@/types/o2o";

function serializeAddress(addr: {
  id: string;
  label: string;
  recipientName: string;
  recipientPhone: string;
  fullAddress: string;
  latitude: Prisma.Decimal | null;
  longitude: Prisma.Decimal | null;
  notes: string | null;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}): ConsumerAddressDTO {
  return {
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
  };
}

export const consumerRepository = {
  async findByPhone(normalizedPhone: string) {
    return prisma.consumerAccount.findUnique({
      where: { phone: normalizedPhone },
      include: {
        addresses: {
          orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
        },
      },
    });
  },

  async findProfileById(consumerId: string): Promise<ConsumerProfileDTO | null> {
    const consumer = await prisma.consumerAccount.findUnique({
      where: { id: consumerId },
      include: {
        addresses: {
          orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
        },
      },
    });

    if (!consumer) return null;
    return {
      id: consumer.id,
      phone: consumer.phone,
      fullName: consumer.fullName,
      email: consumer.email,
      createdAt: consumer.createdAt.toISOString(),
      addresses: consumer.addresses.map(serializeAddress),
    };
  },

  async createConsumerAccount(input: {
    phone: string;
    fullName: string;
    email: string | null;
    passwordHash: string;
    initialAddress?: {
      label: string;
      fullAddress: string;
      notes: string | null;
    };
  }): Promise<ConsumerProfileDTO> {
    const created = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const account = await tx.consumerAccount.create({
          data: {
            phone: input.phone,
            fullName: input.fullName,
            email: input.email,
            passwordHash: input.passwordHash,
            isActive: true,
            lastLoginAt: nowUtc(),
            ...(input.initialAddress
              ? {
                  addresses: {
                    create: {
                      label: input.initialAddress.label,
                      recipientName: input.fullName,
                      recipientPhone: input.phone,
                      fullAddress: input.initialAddress.fullAddress,
                      notes: input.initialAddress.notes,
                      isDefault: true,
                    },
                  },
                }
              : {}),
          },
          include: {
            addresses: {
              orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
            },
          },
        });

        return account;
      },
    );

    return {
      id: created.id,
      phone: created.phone,
      fullName: created.fullName,
      email: created.email,
      createdAt: created.createdAt.toISOString(),
      addresses: created.addresses.map(serializeAddress),
    };
  },

  async touchLastLogin(consumerId: string): Promise<void> {
    await prisma.consumerAccount.update({
      where: { id: consumerId },
      data: { lastLoginAt: nowUtc() },
    });
  },

  async findAuthById(consumerId: string) {
    return prisma.consumerAccount.findUnique({
      where: { id: consumerId },
      select: {
        id: true,
        passwordHash: true,
        isActive: true,
      },
    });
  },

  async updatePasswordHash(
    consumerId: string,
    passwordHash: string,
  ): Promise<{ tokenVersion: number }> {
    const updated = await prisma.consumerAccount.update({
      where: { id: consumerId },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
      select: { tokenVersion: true },
    });
    return { tokenVersion: updated.tokenVersion };
  },

  async updateProfile(input: {
    consumerId: string;
    fullName: string;
    email?: string | null;
  }): Promise<ConsumerProfileDTO> {
    const updated = await prisma.consumerAccount.update({
      where: { id: input.consumerId },
      data: {
        fullName: input.fullName,
        ...(input.email !== undefined ? { email: input.email } : {}),
      },
      include: {
        addresses: {
          orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
        },
      },
    });

    return {
      id: updated.id,
      phone: updated.phone,
      fullName: updated.fullName,
      email: updated.email,
      createdAt: updated.createdAt.toISOString(),
      addresses: updated.addresses.map(serializeAddress),
    };
  },

  async listAddresses(consumerId: string): Promise<ConsumerAddressDTO[]> {
    const rows = await prisma.consumerAddress.findMany({
      where: { consumerId },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    });
    return rows.map(serializeAddress);
  },

  async createAddress(input: {
    consumerId: string;
    label: string;
    recipientName: string;
    recipientPhone: string;
    fullAddress: string;
    latitude?: number | null;
    longitude?: number | null;
    notes: string | null;
    isDefault?: boolean;
  }): Promise<ConsumerAddressDTO> {
    const created = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const existingCount = await tx.consumerAddress.count({
          where: { consumerId: input.consumerId },
        });
        if (existingCount >= 20) {
          throw new AppError(
            "Maksimal 20 alamat pengiriman tersimpan per akun.",
            400,
          );
        }
        const shouldBeDefault = Boolean(input.isDefault) || existingCount === 0;

        if (shouldBeDefault) {
          await tx.consumerAddress.updateMany({
            where: { consumerId: input.consumerId, isDefault: true },
            data: { isDefault: false },
          });
        }

        return tx.consumerAddress.create({
          data: {
            consumerId: input.consumerId,
            label: input.label,
            recipientName: input.recipientName,
            recipientPhone: input.recipientPhone,
            fullAddress: input.fullAddress,
            latitude:
              input.latitude !== undefined && input.latitude !== null
                ? new Decimal(input.latitude).toFixed(7)
                : null,
            longitude:
              input.longitude !== undefined && input.longitude !== null
                ? new Decimal(input.longitude).toFixed(7)
                : null,
            notes: input.notes,
            isDefault: shouldBeDefault,
          },
        });
      },
    );

    return serializeAddress(created);
  },

  async updateAddress(input: {
    consumerId: string;
    addressId: string;
    label: string;
    recipientName: string;
    recipientPhone: string;
    fullAddress: string;
    latitude?: number | null;
    longitude?: number | null;
    notes: string | null;
    isDefault?: boolean;
  }): Promise<ConsumerAddressDTO> {
    const updated = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const existing = await tx.consumerAddress.findFirst({
          where: { id: input.addressId, consumerId: input.consumerId },
        });
        if (!existing) {
          throw new NotFoundError("Alamat tidak ditemukan.");
        }

        let nextDefault =
          input.isDefault !== undefined ? input.isDefault : existing.isDefault;

        if (nextDefault) {
          await tx.consumerAddress.updateMany({
            where: {
              consumerId: input.consumerId,
              id: { not: existing.id },
              isDefault: true,
            },
            data: { isDefault: false },
          });
        } else if (existing.isDefault && input.isDefault === false) {
          const fallbackAddr = await tx.consumerAddress.findFirst({
            where: {
              consumerId: input.consumerId,
              id: { not: existing.id },
            },
            orderBy: { updatedAt: "desc" },
          });
          if (fallbackAddr) {
            await tx.consumerAddress.update({
              where: { id: fallbackAddr.id },
              data: { isDefault: true },
            });
          } else {
            nextDefault = true;
          }
        }

        return tx.consumerAddress.update({
          where: { id: existing.id },
          data: {
            label: input.label,
            recipientName: input.recipientName,
            recipientPhone: input.recipientPhone,
            fullAddress: input.fullAddress,
            ...(input.latitude !== undefined
              ? {
                  latitude:
                    input.latitude !== null
                      ? new Decimal(input.latitude).toFixed(7)
                      : null,
                }
              : {}),
            ...(input.longitude !== undefined
              ? {
                  longitude:
                    input.longitude !== null
                      ? new Decimal(input.longitude).toFixed(7)
                      : null,
                }
              : {}),
            notes: input.notes,
            isDefault: nextDefault,
          },
        });
      },
    );

    return serializeAddress(updated);
  },

  async deleteAddress(input: {
    consumerId: string;
    addressId: string;
  }): Promise<void> {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existing = await tx.consumerAddress.findFirst({
        where: { id: input.addressId, consumerId: input.consumerId },
      });
      if (!existing) {
        throw new NotFoundError("Alamat tidak ditemukan.");
      }

      await tx.consumerAddress.delete({
        where: { id: existing.id },
      });

      if (existing.isDefault) {
        const nextAddr = await tx.consumerAddress.findFirst({
          where: { consumerId: input.consumerId },
          orderBy: { updatedAt: "desc" },
        });
        if (nextAddr) {
          await tx.consumerAddress.update({
            where: { id: nextAddr.id },
            data: { isDefault: true },
          });
        }
      }
    });
  },

  async listOrdersForConsumer(params: {
    consumerId: string;
    normalizedPhone: string;
    status?: ConsumerOrderFilter;
    q?: string;
    limit?: number;
    offset?: number;
  }): Promise<{
    orders: OnlineOrderDTO[];
    hasMore: boolean;
    counts: {
      activeCount: number;
      completedCount: number;
      cancelledCount: number;
      allCount: number;
    };
  }> {
    const ownershipWhere: Prisma.OnlineOrderWhereInput = {
      consumerAccountId: params.consumerId,
    };

    const statusWhere: Prisma.OnlineOrderWhereInput =
      params.status === "ACTIVE"
        ? { status: { notIn: ["COMPLETED", "CANCELLED"] } }
        : params.status === "COMPLETED"
          ? { status: "COMPLETED" }
          : params.status === "CANCELLED"
            ? { status: "CANCELLED" }
            : {};

    const keyword = params.q?.trim();
    const searchWhere: Prisma.OnlineOrderWhereInput = keyword
      ? {
          OR: [
            { orderNumber: { contains: keyword } },
            { tenant: { name: { contains: keyword } } },
            { store: { name: { contains: keyword } } },
            { items: { some: { productNameSnapshot: { contains: keyword } } } },
          ],
        }
      : {};

    const limit = Math.min(Math.max(params.limit ?? 20, 1), 60);
    const offset = Math.max(params.offset ?? 0, 0);

    const [ordersRaw, grouped] = await Promise.all([
      prisma.onlineOrder.findMany({
        where: {
          ...ownershipWhere,
          ...statusWhere,
          ...searchWhere,
        },
        include: ONLINE_ORDER_INCLUDE,
        orderBy: [{ createdAt: "desc" }],
        skip: offset,
        take: limit + 1,
      }),
      prisma.onlineOrder.groupBy({
        by: ["status"],
        where: ownershipWhere,
        _count: { _all: true },
      }),
    ]);

    const hasMore = ordersRaw.length > limit;
    const slicedOrders = hasMore ? ordersRaw.slice(0, limit) : ordersRaw;

    let activeCount = 0;
    let completedCount = 0;
    let cancelledCount = 0;
    for (const g of grouped) {
      if (g.status === "COMPLETED") {
        completedCount += g._count._all;
      } else if (g.status === "CANCELLED") {
        cancelledCount += g._count._all;
      } else {
        activeCount += g._count._all;
      }
    }

    return {
      orders: slicedOrders.map((o) =>
        serializeOnlineOrder(o, {
          includePublicToken: true,
          maskSensitive: false,
        }),
      ),
      hasMore,
      counts: {
        activeCount,
        completedCount,
        cancelledCount,
        allCount: activeCount + completedCount + cancelledCount,
      },
    };
  },
};
