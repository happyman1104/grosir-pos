import bcrypt from "bcryptjs";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from "@/lib/errors";
import {
  clearSessionCookie,
  getSessionFromCookie,
  setSessionCookie,
} from "@/server/auth/cookies";
import { getVerifiedAuthContext } from "@/server/auth/guard";
import { authRepository } from "@/server/repositories/auth.repository";
import type { VerifiedAuthContext } from "@/types/auth";
import type { TenantRole } from "@/types/enums";

export const authService = {
  async registerOwner(input: {
    tenantName: string;
    tenantSlug: string;
    businessType: string;
    storeCode: string;
    storeName: string;
    ownerFullName: string;
    ownerEmail: string;
    ownerPhone?: string;
    password: string;
    ipAddress?: string | null;
  }) {
    const existingEmail = await authRepository.findUserByEmail(
      input.ownerEmail,
    );
    if (existingEmail) {
      throw new ConflictError("Email ini sudah terdaftar. Silakan login.");
    }

    const existingSlug = await authRepository.findTenantBySlug(
      input.tenantSlug,
    );
    if (existingSlug) {
      throw new ConflictError(
        "Kode/slug toko sudah digunakan. Pilih kode toko lain.",
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    const { tenant, store, user } =
      await authRepository.registerTenantWithOwner({
        tenantName: input.tenantName,
        tenantSlug: input.tenantSlug,
        businessType: input.businessType,
        storeCode: input.storeCode,
        storeName: input.storeName,
        ownerFullName: input.ownerFullName,
        ownerEmail: input.ownerEmail,
        ownerPhone: input.ownerPhone,
        passwordHash,
      });

    await setSessionCookie({
      userId: user.id,
      tenantId: tenant.id,
      storeId: store.id,
      deviceId: null,
      role: "OWNER",
      tokenVersion: user.tokenVersion,
    });

    await authRepository.createAuditLog({
      tenantId: tenant.id,
      storeId: store.id,
      actorUserId: user.id,
      action: "TENANT_REGISTERED",
      entityType: "TENANT",
      entityId: tenant.id,
      metadata: {
        tenantSlug: tenant.slug,
        storeCode: store.code,
      },
      ipAddress: input.ipAddress,
    });

    return getVerifiedAuthContext();
  },

  async login(input: {
    email: string;
    password: string;
    preferredTenantId?: string;
    ipAddress?: string | null;
  }) {
    const user = await authRepository.findUserByEmailWithMemberships(
      input.email,
    );

    if (!user || !user.isActive) {
      throw new UnauthorizedError("Email atau kata sandi salah.");
    }

    const isPasswordValid = await bcrypt.compare(
      input.password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedError("Email atau kata sandi salah.");
    }

    const activeMemberships = user.memberships.filter((m) => m.tenant.isActive);
    if (activeMemberships.length === 0) {
      throw new ForbiddenError(
        "Akun Anda belum terhubung ke toko (tenant) aktif mana pun.",
      );
    }

    const selectedMembership = input.preferredTenantId
      ? activeMemberships.find((m) => m.tenantId === input.preferredTenantId)
      : activeMemberships[0];

    if (!selectedMembership) {
      throw new ForbiddenError("Anda tidak terdaftar pada tenant tersebut.");
    }

    const role = selectedMembership.role as TenantRole;
    const stores = selectedMembership.tenant.stores;

    if (stores.length === 0) {
      throw new AppError(
        "Tenant belum memiliki outlet (cabang) yang aktif.",
        400,
        "NO_ACTIVE_STORE",
      );
    }

    const isManagerRole = role === "OWNER" || role === "ADMIN";
    let initialStore = selectedMembership.defaultStoreId
      ? stores.find((s) => s.id === selectedMembership.defaultStoreId)
      : undefined;

    if (!initialStore) {
      if (!isManagerRole) {
        throw new ForbiddenError(
          "Akun Anda belum ditugaskan ke cabang aktif atau cabang tugas sedang tidak aktif.",
        );
      }
      initialStore = stores.find((s) => s.isMain) ?? stores[0];
    }

    const existingSession = await getSessionFromCookie();
    const preservedDeviceId =
      existingSession &&
      existingSession.tenantId === selectedMembership.tenantId &&
      existingSession.storeId === initialStore.id
        ? existingSession.deviceId
        : null;

    await setSessionCookie({
      userId: user.id,
      tenantId: selectedMembership.tenantId,
      storeId: initialStore.id,
      deviceId: preservedDeviceId,
      role,
      tokenVersion: user.tokenVersion,
    });

    await authRepository.createAuditLog({
      tenantId: selectedMembership.tenantId,
      storeId: initialStore.id,
      actorUserId: user.id,
      deviceId: preservedDeviceId,
      action: "USER_LOGIN",
      entityType: "APP_USER",
      entityId: user.id,
      metadata: { role, storeCode: initialStore.code },
      ipAddress: input.ipAddress,
    });

    return getVerifiedAuthContext();
  },

  async switchContext(input: {
    tenantId?: string;
    storeId: string;
    ipAddress?: string | null;
  }) {
    const current = await getVerifiedAuthContext();
    if (!current) {
      throw new UnauthorizedError();
    }

    const targetTenantId = input.tenantId ?? current.tenant.id;
    if (
      targetTenantId === current.tenant.id &&
      input.storeId !== current.store.id &&
      !current.canSwitchStore
    ) {
      throw new ForbiddenError(
        "Peran Anda tidak diizinkan berpindah cabang.",
      );
    }

    const targetMembership = current.memberships.find(
      (m) => m.tenantId === targetTenantId,
    );

    if (!targetMembership) {
      throw new ForbiddenError("Akses ke tenant tujuan ditolak.");
    }

    const targetStore = targetMembership.stores.find(
      (s) => s.id === input.storeId,
    );
    if (!targetStore) {
      throw new ForbiddenError(
        "Outlet tujuan tidak ditemukan atau Anda tidak memiliki izin akses.",
      );
    }

    const isSameStore =
      targetTenantId === current.tenant.id &&
      targetStore.id === current.store.id;
    const nextDeviceId = isSameStore ? (current.device?.id ?? null) : null;
    const currentUserRecord = await authRepository.findUserById(
      current.user.id,
    );

    await setSessionCookie({
      userId: current.user.id,
      tenantId: targetTenantId,
      storeId: targetStore.id,
      deviceId: nextDeviceId,
      role: targetMembership.role,
      tokenVersion: currentUserRecord?.tokenVersion ?? 1,
    });

    await authRepository.createAuditLog({
      tenantId: targetTenantId,
      storeId: targetStore.id,
      actorUserId: current.user.id,
      deviceId: nextDeviceId,
      action: "CONTEXT_SWITCHED",
      entityType: "STORE",
      entityId: targetStore.id,
      metadata: {
        fromStoreId: current.store.id,
        toStoreId: targetStore.id,
        toStoreCode: targetStore.code,
      },
      ipAddress: input.ipAddress,
    });

    return getVerifiedAuthContext();
  },

  async logout(ipAddress?: string | null) {
    const current = await getVerifiedAuthContext();
    if (current) {
      await authRepository.createAuditLog({
        tenantId: current.tenant.id,
        storeId: current.store.id,
        actorUserId: current.user.id,
        deviceId: current.device?.id ?? null,
        action: "USER_LOGOUT",
        entityType: "APP_USER",
        entityId: current.user.id,
        ipAddress,
      });
    }
    await clearSessionCookie();
  },

  async changePassword(
    auth: VerifiedAuthContext,
    input: {
      currentPassword: string;
      newPassword: string;
    },
    ipAddress?: string | null,
  ) {
    const user = await authRepository.findUserById(auth.user.id);
    if (!user || !user.isActive) {
      throw new UnauthorizedError("Akun pengguna tidak valid atau nonaktif.");
    }

    const isCurrentValid = await bcrypt.compare(
      input.currentPassword,
      user.passwordHash,
    );
    if (!isCurrentValid) {
      throw new AppError(
        "Kata sandi saat ini tidak sesuai.",
        400,
        "INVALID_CURRENT_PASSWORD",
      );
    }

    const nextHash = await bcrypt.hash(input.newPassword, 10);
    const updatedUser = await authRepository.updateUserPasswordHash(
      user.id,
      nextHash,
    );

    // Perbarui cookie sesi perangkat ini agar hanya sesi lain yang otomatis tercabut
    await setSessionCookie({
      userId: auth.user.id,
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      deviceId: auth.device?.id ?? null,
      role: auth.role,
      tokenVersion: updatedUser.tokenVersion,
    });

    await authRepository.createAuditLog({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      action: "USER_PASSWORD_CHANGED",
      entityType: "APP_USER",
      entityId: auth.user.id,
      metadata: { selfService: true },
      ipAddress,
    });
  },
};
