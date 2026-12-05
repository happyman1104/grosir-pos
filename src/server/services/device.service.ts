import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { setSessionCookie } from "@/server/auth/cookies";
import { authRepository } from "@/server/repositories/auth.repository";
import { deviceRepository } from "@/server/repositories/device.repository";
import type { SafeDeviceInfo, VerifiedAuthContext } from "@/types/auth";

function toSafeDevice(device: {
  id: string;
  storeId: string;
  deviceCode: string;
  deviceName: string;
  lastSeenAt: Date | null;
  isActive: boolean;
}): SafeDeviceInfo {
  return {
    id: device.id,
    storeId: device.storeId,
    deviceCode: device.deviceCode,
    deviceName: device.deviceName,
    lastSeenAt: device.lastSeenAt ? device.lastSeenAt.toISOString() : null,
    isActive: device.isActive,
  };
}

export const deviceService = {
  async listStoreDevices(auth: VerifiedAuthContext): Promise<SafeDeviceInfo[]> {
    const devices = await deviceRepository.listByStore(
      auth.tenant.id,
      auth.store.id,
    );
    return devices.map(toSafeDevice);
  },

  async registerAndBindDevice(
    auth: VerifiedAuthContext,
    input: {
      deviceCode: string;
      deviceName: string;
      deviceFingerprint?: string;
      ipAddress?: string | null;
    },
  ): Promise<SafeDeviceInfo> {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat mendaftarkan perangkat baru.",
      );
    }

    const normalizedCode = input.deviceCode.toUpperCase().trim();
    const existing = await deviceRepository.findByStoreAndCode(
      auth.tenant.id,
      auth.store.id,
      normalizedCode,
    );

    if (existing) {
      throw new ConflictError(
        `Kode perangkat "${normalizedCode}" sudah terdaftar pada cabang [${auth.store.code}] ${auth.store.name}.`,
      );
    }

    const created = await deviceRepository.createDevice({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      deviceCode: normalizedCode,
      deviceName: input.deviceName,
      deviceFingerprint: input.deviceFingerprint,
    });

    const currentUser = await authRepository.findUserById(auth.user.id);

    await setSessionCookie({
      userId: auth.user.id,
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      deviceId: created.id,
      role: auth.role,
      tokenVersion: currentUser?.tokenVersion ?? 1,
    });

    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: created.id,
      action: "DEVICE_REGISTERED",
      entityType: "DEVICE",
      entityId: created.id,
      metadata: {
        deviceCode: created.deviceCode,
        deviceName: created.deviceName,
      },
      ipAddress: input.ipAddress,
    });

    return toSafeDevice(created);
  },

  async bindExistingDevice(
    auth: VerifiedAuthContext,
    input: {
      deviceId: string;
      ipAddress?: string | null;
    },
  ): Promise<SafeDeviceInfo> {
    const device = await deviceRepository.findByIdInStore(
      auth.tenant.id,
      auth.store.id,
      input.deviceId,
    );

    if (!device) {
      throw new NotFoundError(
        "Perangkat tidak ditemukan pada outlet aktif ini.",
      );
    }

    if (!device.isActive) {
      throw new ForbiddenError("Perangkat kasir ini telah dinonaktifkan.");
    }

    await deviceRepository.touchLastSeen(auth.tenant.id, device.id);

    const currentUser = await authRepository.findUserById(auth.user.id);

    await setSessionCookie({
      userId: auth.user.id,
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      deviceId: device.id,
      role: auth.role,
      tokenVersion: currentUser?.tokenVersion ?? 1,
    });

    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: device.id,
      action: "DEVICE_BOUND",
      entityType: "DEVICE",
      entityId: device.id,
      metadata: {
        deviceCode: device.deviceCode,
        deviceName: device.deviceName,
      },
      ipAddress: input.ipAddress,
    });

    return toSafeDevice(device);
  },

  async updateDevice(
    auth: VerifiedAuthContext,
    deviceId: string,
    input: {
      deviceName?: string;
      isActive?: boolean;
      ipAddress?: string | null;
    },
  ): Promise<SafeDeviceInfo> {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat mengubah pengaturan perangkat.",
      );
    }

    const before = await deviceRepository.findByIdInStore(
      auth.tenant.id,
      auth.store.id,
      deviceId,
    );

    if (!before) {
      throw new NotFoundError(
        "Perangkat tidak ditemukan pada cabang aktif ini.",
      );
    }

    const updated = await deviceRepository.updateDevice({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      deviceId: before.id,
      deviceName: input.deviceName,
      isActive: input.isActive,
    });

    if (!updated) {
      throw new NotFoundError(
        "Perangkat tidak ditemukan pada cabang aktif ini.",
      );
    }

    // Jika perangkat yang sedang terikat pada sesi ini dinonaktifkan, lepaskan ikatannya
    if (input.isActive === false && auth.device?.id === updated.id) {
      const currentUser = await authRepository.findUserById(auth.user.id);
      await setSessionCookie({
        userId: auth.user.id,
        tenantId: auth.tenant.id,
        storeId: auth.store.id,
        deviceId: null,
        role: auth.role,
        tokenVersion: currentUser?.tokenVersion ?? 1,
      });
    }

    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      action: "DEVICE_UPDATED",
      entityType: "DEVICE",
      entityId: updated.id,
      metadata: {
        deviceCode: updated.deviceCode,
        previousName: before.deviceName,
        newName: updated.deviceName,
        previousIsActive: before.isActive,
        newIsActive: updated.isActive,
      },
      ipAddress: input.ipAddress,
    });

    return toSafeDevice(updated);
  },
};
