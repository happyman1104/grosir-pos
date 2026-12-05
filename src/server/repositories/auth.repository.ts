import { prisma } from "@/infrastructure/database/prisma";

export const authRepository = {
  async findUserByEmailWithMemberships(email: string) {
    return prisma.appUser.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        memberships: {
          where: { isActive: true },
          include: {
            tenant: {
              include: {
                stores: {
                  where: { isActive: true },
                  orderBy: [{ isMain: "desc" }, { code: "asc" }],
                },
              },
            },
          },
        },
      },
    });
  },

  async findUserByEmail(email: string) {
    return prisma.appUser.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
  },

  async findUserById(userId: string) {
    return prisma.appUser.findUnique({
      where: { id: userId },
    });
  },

  async updateUserPasswordHash(userId: string, passwordHash: string) {
    return prisma.appUser.update({
      where: { id: userId },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        tokenVersion: true,
      },
    });
  },

  async findTenantBySlug(slug: string) {
    return prisma.tenant.findUnique({
      where: { slug: slug.toLowerCase().trim() },
    });
  },

  async registerTenantWithOwner(input: {
    tenantName: string;
    tenantSlug: string;
    businessType: string;
    storeCode: string;
    storeName: string;
    ownerFullName: string;
    ownerEmail: string;
    ownerPhone?: string;
    passwordHash: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: input.tenantName.trim(),
          slug: input.tenantSlug.toLowerCase().trim(),
          businessType: input.businessType,
          phone: input.ownerPhone?.trim() || null,
          stockPolicy: "ALLOW_NEGATIVE_WITH_FLAG",
          isActive: true,
        },
      });

      await tx.tenantWallet.create({
        data: {
          tenantId: tenant.id,
          balance: "0.00",
          currency: "IDR",
          isActive: true,
        },
      });

      const store = await tx.store.create({
        data: {
          tenantId: tenant.id,
          code: input.storeCode.toUpperCase().trim(),
          name: input.storeName.trim(),
          phone: input.ownerPhone?.trim() || null,
          isMain: true,
          isActive: true,
        },
      });

      const user = await tx.appUser.create({
        data: {
          email: input.ownerEmail.toLowerCase().trim(),
          fullName: input.ownerFullName.trim(),
          phone: input.ownerPhone?.trim() || null,
          passwordHash: input.passwordHash,
          isActive: true,
        },
      });

      await tx.tenantMember.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          defaultStoreId: store.id,
          role: "OWNER",
          isActive: true,
        },
      });

      return { tenant, store, user };
    });
  },

  async createAuditLog(input: {
    tenantId: string;
    storeId?: string | null;
    actorUserId?: string | null;
    deviceId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
  }) {
    return prisma.auditLog.create({
      data: {
        tenantId: input.tenantId,
        storeId: input.storeId ?? null,
        actorUserId: input.actorUserId ?? null,
        deviceId: input.deviceId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata ? JSON.stringify(input.metadata) : null,
        ipAddress: input.ipAddress ?? null,
      },
    });
  },
};
