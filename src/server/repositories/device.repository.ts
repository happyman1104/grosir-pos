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

  async findByTenantAndCode(tenantId: string, deviceCode: string) {
    return prisma.device.findUnique({
      where: {
        tenantId_deviceCode: {
          tenantId,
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
