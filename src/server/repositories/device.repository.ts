import { prisma } from "@/infrastructure/database/prisma";
import { nowUtc } from "@/lib/timezone";

export const deviceRepository = {
  async listByStore(tenantId: string, storeId: string) {
    return prisma.device.findMany({
      where: {
        tenantId,
        storeId,
      },
      orderBy: [{ isActive: "desc" }, { deviceCode: "asc" }],
    });
  },

  async findByIdInStore(tenantId: string, storeId: string, deviceId: string) {
    return prisma.device.findFirst({
      where: {
        id: deviceId,
        tenantId,
        storeId,
      },
    });
  },

  async findByStoreAndCode(
    tenantId: string,
    storeId: string,
    deviceCode: string,
  ) {
    return prisma.device.findUnique({
      where: {
        tenantId_storeId_deviceCode: {
          tenantId,
          storeId,
          deviceCode: deviceCode.toUpperCase().trim(),
        },
      },
    });
  },

  async createDevice(input: {
    tenantId: string;
    storeId: string;
    deviceCode: string;
    deviceName: string;
    deviceFingerprint?: string | null;
  }) {
    return prisma.device.create({
      data: {
        tenantId: input.tenantId,
        storeId: input.storeId,
        deviceCode: input.deviceCode.toUpperCase().trim(),
        deviceName: input.deviceName.trim(),
        deviceFingerprint: input.deviceFingerprint?.trim() || null,
        lastSeenAt: nowUtc(),
        isActive: true,
      },
    });
  },

  async updateDevice(input: {
    tenantId: string;
    storeId: string;
    deviceId: string;
    deviceName?: string;
    isActive?: boolean;
  }) {
    const existing = await prisma.device.findFirst({
      where: {
        id: input.deviceId,
        tenantId: input.tenantId,
        storeId: input.storeId,
      },
    });

    if (!existing) return null;

    return prisma.device.update({
      where: { id: existing.id },
      data: {
        ...(input.deviceName !== undefined
          ? { deviceName: input.deviceName.trim() }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
  },

  async touchLastSeen(tenantId: string, deviceId: string) {
    return prisma.device.updateMany({
      where: {
        id: deviceId,
        tenantId,
      },
      data: {
        lastSeenAt: nowUtc(),
      },
    });
  },
};
