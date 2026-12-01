import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import type { BusinessType, StockPolicy, TenantRole } from "@/types/enums";
import type {
  StaffMemberDTO,
  StoreManagementDTO,
  TenantProfileDTO,
} from "@/types/settings";

function serializeTenant(tenant: {
  id: string;
  name: string;
  slug: string;
  businessType: string;
  stockPolicy: string;
  tagline: string | null;
  ownerName: string | null;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  operatingHours: string | null;
  receiptFooter: string | null;
  showStoreContactOnReceipt: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): TenantProfileDTO {
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    businessType: tenant.businessType as BusinessType,
    stockPolicy: tenant.stockPolicy as StockPolicy,
    tagline: tenant.tagline,
    ownerName: tenant.ownerName,
    taxId: tenant.taxId,
    email: tenant.email,
    phone: tenant.phone,
    city: tenant.city,
    address: tenant.address,
    operatingHours: tenant.operatingHours,
    receiptFooter: tenant.receiptFooter,
    showStoreContactOnReceipt: tenant.showStoreContactOnReceipt,
    isActive: tenant.isActive,
    createdAt: tenant.createdAt.toISOString(),
    updatedAt: tenant.updatedAt.toISOString(),
  };
}

function serializeStore(store: {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  isMain: boolean;
  isActive: boolean;
  isOnlineEnabled: boolean;
  onlineDeliveryEnabled: boolean;
  onlinePickupEnabled: boolean;
  deliveryFee: Prisma.Decimal;
  minOrderAmount: Prisma.Decimal;
  freeDeliveryMinAmount: Prisma.Decimal | null;
  onlineWhatsapp: string | null;
  onlinePaymentNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count: {
    devices: number;
    defaultMembers: number;
  };
}): StoreManagementDTO {
  return {
    id: store.id,
    code: store.code,
    name: store.name,
    phone: store.phone,
    address: store.address,
    isMain: store.isMain,
    isActive: store.isActive,
    isOnlineEnabled: store.isOnlineEnabled,
    onlineDeliveryEnabled: store.onlineDeliveryEnabled,
    onlinePickupEnabled: store.onlinePickupEnabled,
    deliveryFee: store.deliveryFee.toFixed(2),
    minOrderAmount: store.minOrderAmount.toFixed(2),
    freeDeliveryMinAmount: store.freeDeliveryMinAmount
      ? store.freeDeliveryMinAmount.toFixed(2)
      : null,
    onlineWhatsapp: store.onlineWhatsapp,
    onlinePaymentNotes: store.onlinePaymentNotes,
    deviceCount: store._count.devices,
    staffCount: store._count.defaultMembers,
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString(),
  };
}

function serializeMember(member: {
  id: string;
  userId: string;
  role: string;
  defaultStoreId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  user: {
    fullName: string;
    email: string;
    phone: string | null;
    isActive: boolean;
  };
  defaultStore: {
    code: string;
    name: string;
  } | null;
}): StaffMemberDTO {
  return {
    memberId: member.id,
    userId: member.userId,
    fullName: member.user.fullName,
    email: member.user.email,
    phone: member.user.phone,
    role: member.role as TenantRole,
    defaultStoreId: member.defaultStoreId,
    defaultStoreCode: member.defaultStore?.code ?? null,
    defaultStoreName: member.defaultStore?.name ?? null,
    isActive: member.isActive,
    userIsActive: member.user.isActive,
    createdAt: member.createdAt.toISOString(),
    updatedAt: member.updatedAt.toISOString(),
  };
}

export const settingsRepository = {
  // ============================================================================
  // TENANT PROFILE
  // ============================================================================
  async findTenantById(tenantId: string): Promise<TenantProfileDTO | null> {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    return tenant ? serializeTenant(tenant) : null;
  },

  async updateTenantProfile(input: {
    tenantId: string;
    storeId: string;
    actorUserId: string;
    deviceId: string | null;
    name: string;
    businessType: BusinessType;
    stockPolicy: StockPolicy;
    tagline: string | null;
    ownerName: string | null;
    taxId: string | null;
    email: string | null;
    phone: string | null;
    city: string | null;
    address: string | null;
    operatingHours: string | null;
    receiptFooter: string | null;
    showStoreContactOnReceipt: boolean;
    ipAddress?: string | null;
  }): Promise<TenantProfileDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const updated = await tx.tenant.update({
        where: { id: input.tenantId },
        data: {
          name: input.name,
          businessType: input.businessType,
          stockPolicy: input.stockPolicy,
          tagline: input.tagline,
          ownerName: input.ownerName,
          taxId: input.taxId,
          email: input.email,
          phone: input.phone,
          city: input.city,
          address: input.address,
          operatingHours: input.operatingHours,
          receiptFooter: input.receiptFooter,
          showStoreContactOnReceipt: input.showStoreContactOnReceipt,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "TENANT_SETTINGS_UPDATED",
          entityType: "TENANT",
          entityId: updated.id,
          metadata: JSON.stringify({
            name: updated.name,
            businessType: updated.businessType,
            stockPolicy: updated.stockPolicy,
            ownerName: updated.ownerName,
            city: updated.city,
            showStoreContactOnReceipt: updated.showStoreContactOnReceipt,
            hasReceiptFooter: Boolean(updated.receiptFooter),
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return serializeTenant(updated);
    });
  },

  // ============================================================================
  // STORES (MULTI-OUTLET)
  // ============================================================================
  async listStoresByTenant(tenantId: string): Promise<StoreManagementDTO[]> {
    const stores = await prisma.store.findMany({
      where: { tenantId },
      include: {
        _count: {
          select: {
            devices: true,
            defaultMembers: true,
          },
        },
      },
      orderBy: [{ isMain: "desc" }, { isActive: "desc" }, { code: "asc" }],
    });

    return stores.map(serializeStore);
  },

  async findStoreById(tenantId: string, storeId: string) {
    return prisma.store.findFirst({
      where: { id: storeId, tenantId },
    });
  },

  async findStoreByCode(tenantId: string, code: string) {
    return prisma.store.findUnique({
      where: {
        tenantId_code: {
          tenantId,
          code,
        },
      },
    });
  },

  async countActiveStores(tenantId: string): Promise<number> {
    return prisma.store.count({
      where: { tenantId, isActive: true },
    });
  },

  async createStore(input: {
    tenantId: string;
    activeStoreId: string;
    actorUserId: string;
    deviceId: string | null;
    code: string;
    name: string;
    phone: string | null;
    address: string | null;
    ipAddress?: string | null;
  }): Promise<StoreManagementDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.store.create({
        data: {
          tenantId: input.tenantId,
          code: input.code,
          name: input.name,
          phone: input.phone,
          address: input.address,
          isMain: false,
          isActive: true,
        },
        include: {
          _count: {
            select: {
              devices: true,
              defaultMembers: true,
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.activeStoreId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "STORE_CREATED",
          entityType: "STORE",
          entityId: created.id,
          metadata: JSON.stringify({
            code: created.code,
            name: created.name,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return serializeStore(created);
    });
  },

  async updateStore(input: {
    tenantId: string;
    activeStoreId: string;
    storeId: string;
    actorUserId: string;
    deviceId: string | null;
    code: string;
    name: string;
    phone: string | null;
    address: string | null;
    isMain: boolean;
    isActive: boolean;
    isOnlineEnabled: boolean;
    onlineDeliveryEnabled: boolean;
    onlinePickupEnabled: boolean;
    deliveryFee: string;
    minOrderAmount: string;
    freeDeliveryMinAmount: string | null;
    onlineWhatsapp: string | null;
    onlinePaymentNotes: string | null;
    ipAddress?: string | null;
  }): Promise<StoreManagementDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      if (input.isMain) {
        await tx.store.updateMany({
          where: {
            tenantId: input.tenantId,
            id: { not: input.storeId },
            isMain: true,
          },
          data: { isMain: false },
        });
      }

      const updated = await tx.store.update({
        where: { id: input.storeId },
        data: {
          code: input.code,
          name: input.name,
          phone: input.phone,
          address: input.address,
          isMain: input.isMain,
          isActive: input.isActive,
          isOnlineEnabled: input.isOnlineEnabled,
          onlineDeliveryEnabled: input.onlineDeliveryEnabled,
          onlinePickupEnabled: input.onlinePickupEnabled,
          deliveryFee: new Decimal(input.deliveryFee).toFixed(2),
          minOrderAmount: new Decimal(input.minOrderAmount).toFixed(2),
          freeDeliveryMinAmount: input.freeDeliveryMinAmount
            ? new Decimal(input.freeDeliveryMinAmount).toFixed(2)
            : null,
          onlineWhatsapp: input.onlineWhatsapp,
          onlinePaymentNotes: input.onlinePaymentNotes,
        },
        include: {
          _count: {
            select: {
              devices: true,
              defaultMembers: true,
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.activeStoreId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "STORE_UPDATED",
          entityType: "STORE",
          entityId: updated.id,
          metadata: JSON.stringify({
            code: updated.code,
            name: updated.name,
            isMain: updated.isMain,
            isActive: updated.isActive,
            isOnlineEnabled: updated.isOnlineEnabled,
            deliveryFee: updated.deliveryFee.toFixed(2),
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return serializeStore(updated);
    });
  },

  // ============================================================================
  // STAFF & RBAC MEMBERS
  // ============================================================================
  async listStaffByTenant(tenantId: string): Promise<StaffMemberDTO[]> {
    const members = await prisma.tenantMember.findMany({
      where: { tenantId },
      include: {
        user: {
          select: {
            fullName: true,
            email: true,
            phone: true,
            isActive: true,
          },
        },
        defaultStore: {
          select: {
            code: true,
            name: true,
          },
        },
      },
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    });

    return members.map(serializeMember);
  },

  async findMemberById(tenantId: string, memberId: string) {
    return prisma.tenantMember.findFirst({
      where: { id: memberId, tenantId },
      include: {
        user: {
          include: {
            _count: {
              select: { memberships: true },
            },
          },
        },
        defaultStore: {
          select: { code: true, name: true },
        },
      },
    });
  },

  async findUserByEmailWithMemberships(email: string) {
    return prisma.appUser.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        memberships: {
          select: { tenantId: true },
        },
      },
    });
  },

  async countActiveOwners(tenantId: string): Promise<number> {
    return prisma.tenantMember.count({
      where: {
        tenantId,
        role: "OWNER",
        isActive: true,
      },
    });
  },

  async createStaffAccount(input: {
    tenantId: string;
    activeStoreId: string;
    actorUserId: string;
    deviceId: string | null;
    fullName: string;
    email: string;
    phone: string | null;
    passwordHash: string;
    role: TenantRole;
    defaultStoreId: string | null;
    ipAddress?: string | null;
  }): Promise<StaffMemberDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const user = await tx.appUser.create({
        data: {
          email: input.email,
          fullName: input.fullName,
          phone: input.phone,
          passwordHash: input.passwordHash,
          isActive: true,
        },
      });

      const member = await tx.tenantMember.create({
        data: {
          tenantId: input.tenantId,
          userId: user.id,
          role: input.role,
          defaultStoreId: input.defaultStoreId,
          isActive: true,
        },
        include: {
          user: {
            select: {
              fullName: true,
              email: true,
              phone: true,
              isActive: true,
            },
          },
          defaultStore: {
            select: {
              code: true,
              name: true,
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.activeStoreId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "STAFF_CREATED",
          entityType: "TENANT_MEMBER",
          entityId: member.id,
          metadata: JSON.stringify({
            email: user.email,
            role: member.role,
            defaultStoreId: member.defaultStoreId,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return serializeMember(member);
    });
  },

  async updateStaffMember(input: {
    tenantId: string;
    activeStoreId: string;
    memberId: string;
    userId: string;
    actorUserId: string;
    deviceId: string | null;
    fullName: string;
    phone: string | null;
    role: TenantRole;
    defaultStoreId: string | null;
    isActive: boolean;
    passwordHash?: string;
    canUpdateUserProfile: boolean;
    ipAddress?: string | null;
  }): Promise<StaffMemberDTO> {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      if (input.canUpdateUserProfile) {
        await tx.appUser.update({
          where: { id: input.userId },
          data: {
            fullName: input.fullName,
            phone: input.phone,
            ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
          },
        });
      }

      const updated = await tx.tenantMember.update({
        where: { id: input.memberId },
        data: {
          role: input.role,
          defaultStoreId: input.defaultStoreId,
          isActive: input.isActive,
        },
        include: {
          user: {
            select: {
              fullName: true,
              email: true,
              phone: true,
              isActive: true,
            },
          },
          defaultStore: {
            select: {
              code: true,
              name: true,
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.activeStoreId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: input.passwordHash ? "STAFF_PASSWORD_RESET" : "STAFF_UPDATED",
          entityType: "TENANT_MEMBER",
          entityId: updated.id,
          metadata: JSON.stringify({
            email: updated.user.email,
            role: updated.role,
            defaultStoreId: updated.defaultStoreId,
            isActive: updated.isActive,
            passwordReset: Boolean(input.passwordHash),
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });

      return serializeMember(updated);
    });
  },
};
