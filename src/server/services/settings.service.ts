import bcrypt from "bcryptjs";
import type {
  CreateStaffInput,
  CreateStoreInput,
  UpdateStaffInput,
  UpdateStoreInput,
  UpdateTenantSettingsInput,
} from "@/features/settings/schemas";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors";
import { settingsRepository } from "@/server/repositories/settings.repository";
import type { VerifiedAuthContext } from "@/types/auth";

export const settingsService = {
  // ============================================================================
  // TENANT SETTINGS
  // ============================================================================
  async getTenantProfile(auth: VerifiedAuthContext) {
    const profile = await settingsRepository.findTenantById(auth.tenant.id);
    if (!profile) {
      throw new NotFoundError("Data toko tidak ditemukan.");
    }
    return profile;
  },

  async updateTenantProfile(
    auth: VerifiedAuthContext,
    input: UpdateTenantSettingsInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER") {
      throw new ForbiddenError(
        "Hanya OWNER yang dapat mengubah profil dan kebijakan inti toko.",
      );
    }

    return settingsRepository.updateTenantProfile({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      name: input.name.trim(),
      businessType: input.businessType,
      stockPolicy: input.stockPolicy,
      tagline: input.tagline?.trim() || null,
      ownerName: input.ownerName?.trim() || null,
      taxId: input.taxId?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      city: input.city?.trim() || null,
      address: input.address?.trim() || null,
      operatingHours: input.operatingHours?.trim() || null,
      receiptFooter: input.receiptFooter?.trim() || null,
      showStoreContactOnReceipt: input.showStoreContactOnReceipt ?? true,
      taxEnabled: input.taxEnabled,
      taxRatePct: input.taxRatePct,
      cashierMaxDiscountPct: input.cashierMaxDiscountPct,
      ipAddress,
    });
  },

  // ============================================================================
  // MULTI-OUTLET STORES
  // ============================================================================
  async listStores(auth: VerifiedAuthContext) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat melihat manajemen cabang.",
      );
    }
    return settingsRepository.listStoresByTenant(auth.tenant.id);
  },

  async createStore(
    auth: VerifiedAuthContext,
    input: CreateStoreInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat menambahkan cabang baru.",
      );
    }

    const normalizedCode = input.code.toUpperCase().trim();
    const existing = await settingsRepository.findStoreByCode(
      auth.tenant.id,
      normalizedCode,
    );
    if (existing) {
      throw new ConflictError(
        `Kode cabang "${normalizedCode}" sudah digunakan pada toko ini.`,
      );
    }

    return settingsRepository.createStore({
      tenantId: auth.tenant.id,
      activeStoreId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      code: normalizedCode,
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      ipAddress,
    });
  },

  async updateStore(
    auth: VerifiedAuthContext,
    storeId: string,
    input: UpdateStoreInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat mengubah data cabang.",
      );
    }

    const existing = await settingsRepository.findStoreById(
      auth.tenant.id,
      storeId,
    );
    if (!existing) {
      throw new NotFoundError("Data cabang tidak ditemukan.");
    }

    const normalizedCode = input.code.toUpperCase().trim();
    if (normalizedCode !== existing.code) {
      const taken = await settingsRepository.findStoreByCode(
        auth.tenant.id,
        normalizedCode,
      );
      if (taken && taken.id !== storeId) {
        throw new ConflictError(
          `Kode cabang "${normalizedCode}" sudah digunakan cabang lain.`,
        );
      }
    }

    const nextIsActive = input.isActive ?? existing.isActive;
    const nextIsMain = input.isMain ?? existing.isMain;

    if (existing.isMain && !nextIsMain) {
      throw new AppError(
        "Harus selalu ada satu cabang utama. Jadikan cabang lain sebagai cabang utama untuk memindahkannya.",
        400,
      );
    }

    if (!nextIsActive) {
      if (storeId === auth.store.id) {
        throw new AppError(
          "Tidak dapat menonaktifkan cabang yang sedang aktif Anda gunakan. Pindah ke cabang lain terlebih dahulu.",
          400,
        );
      }
      if (existing.isMain || nextIsMain) {
        throw new AppError(
          "Cabang utama tidak dapat dinonaktifkan. Tetapkan cabang lain sebagai cabang utama terlebih dahulu.",
          400,
        );
      }
      const activeCount = await settingsRepository.countActiveStores(
        auth.tenant.id,
      );
      if (existing.isActive && activeCount <= 1) {
        throw new AppError("Toko wajib memiliki minimal satu cabang aktif.", 400);
      }
    }

    const nextIsOnlineEnabled =
      input.isOnlineEnabled ?? existing.isOnlineEnabled;
    const nextDeliveryEnabled =
      input.onlineDeliveryEnabled ?? existing.onlineDeliveryEnabled;
    const nextPickupEnabled =
      input.onlinePickupEnabled ?? existing.onlinePickupEnabled;

    if (nextIsOnlineEnabled && !nextDeliveryEnabled && !nextPickupEnabled) {
      throw new AppError(
        "Aktifkan minimal satu layanan (Antar Kurir atau Ambil di Toko) saat etalase online aktif.",
        400,
      );
    }

    const nextFreeDelivery =
      input.freeDeliveryMinAmount === undefined
        ? existing.freeDeliveryMinAmount?.toFixed(2) ?? null
        : input.freeDeliveryMinAmount === null ||
            input.freeDeliveryMinAmount === ""
          ? null
          : input.freeDeliveryMinAmount;

    const nextLatitude =
      input.latitude === undefined
        ? existing.latitude
          ? Number(existing.latitude.toString())
          : null
        : input.latitude;
    const nextLongitude =
      input.longitude === undefined
        ? existing.longitude
          ? Number(existing.longitude.toString())
          : null
        : input.longitude;

    const nextMaxDeliveryRadius =
      input.maxDeliveryRadiusKm === undefined
        ? existing.maxDeliveryRadiusKm?.toFixed(2) ?? null
        : input.maxDeliveryRadiusKm;

    return settingsRepository.updateStore({
      tenantId: auth.tenant.id,
      activeStoreId: auth.store.id,
      storeId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      code: normalizedCode,
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      latitude: nextLatitude,
      longitude: nextLongitude,
      isMain: nextIsMain,
      isActive: nextIsActive,
      isOnlineEnabled: nextIsOnlineEnabled,
      onlineDeliveryEnabled: nextDeliveryEnabled,
      onlinePickupEnabled: nextPickupEnabled,
      deliveryFee: input.deliveryFee ?? existing.deliveryFee.toFixed(2),
      deliveryFeePerKm:
        input.deliveryFeePerKm ?? existing.deliveryFeePerKm.toFixed(2),
      maxDeliveryRadiusKm: nextMaxDeliveryRadius,
      minOrderAmount:
        input.minOrderAmount ?? existing.minOrderAmount.toFixed(2),
      freeDeliveryMinAmount: nextFreeDelivery,
      onlineWhatsapp:
        input.onlineWhatsapp !== undefined
          ? input.onlineWhatsapp?.trim() || null
          : existing.onlineWhatsapp,
      onlinePaymentNotes:
        input.onlinePaymentNotes !== undefined
          ? input.onlinePaymentNotes?.trim() || null
          : existing.onlinePaymentNotes,
      ipAddress,
    });
  },

  // ============================================================================
  // STAFF & RBAC MANAGEMENT
  // ============================================================================
  async listStaff(auth: VerifiedAuthContext) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat melihat daftar staf.",
      );
    }
    return settingsRepository.listStaffByTenant(auth.tenant.id);
  },

  async createStaff(
    auth: VerifiedAuthContext,
    input: CreateStaffInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat menambahkan staf baru.",
      );
    }

    if (input.role === "OWNER" && auth.role !== "OWNER") {
      throw new ForbiddenError(
        "Hanya OWNER yang dapat membuat akun dengan peran OWNER.",
      );
    }

    const requiresStore =
      input.role === "CASHIER" || input.role === "STOCK_KEEPER";
    const assignedStoreId = input.defaultStoreId ?? null;

    if (requiresStore && !assignedStoreId) {
      throw new AppError(
        "Peran CASHIER dan STOCK_KEEPER wajib ditugaskan ke salah satu cabang aktif.",
        400,
      );
    }

    if (assignedStoreId) {
      const store = await settingsRepository.findStoreById(
        auth.tenant.id,
        assignedStoreId,
      );
      if (!store || !store.isActive) {
        throw new AppError(
          "Cabang penugasan tidak ditemukan atau sedang nonaktif.",
          400,
        );
      }
    }

    const normalizedEmail = input.email.toLowerCase().trim();
    const existingUser =
      await settingsRepository.findUserByEmailWithMemberships(normalizedEmail);

    if (existingUser) {
      const alreadyInTenant = existingUser.memberships.some(
        (m) => m.tenantId === auth.tenant.id,
      );
      if (alreadyInTenant) {
        throw new ConflictError(
          "Email ini sudah terdaftar sebagai staf pada toko ini.",
        );
      }
      throw new ConflictError(
        "Alamat email ini tidak tersedia. Silakan gunakan alamat email lain.",
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const isSupervisorRole = input.role === "OWNER" || input.role === "ADMIN";
    const cleanPin = input.supervisorPin?.trim() || null;
    const pinHash =
      isSupervisorRole && cleanPin ? await bcrypt.hash(cleanPin, 10) : null;

    return settingsRepository.createStaffAccount({
      tenantId: auth.tenant.id,
      activeStoreId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      phone: input.phone?.trim() || null,
      passwordHash,
      pinHash,
      role: input.role,
      defaultStoreId: assignedStoreId,
      ipAddress,
    });
  },

  async updateStaff(
    auth: VerifiedAuthContext,
    memberId: string,
    input: UpdateStaffInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat mengubah data staf.",
      );
    }

    const target = await settingsRepository.findMemberById(
      auth.tenant.id,
      memberId,
    );
    if (!target) {
      throw new NotFoundError("Data staf tidak ditemukan.");
    }

    // Cegah privilege escalation oleh ADMIN
    if (target.role === "OWNER" && auth.role !== "OWNER") {
      throw new ForbiddenError(
        "ADMIN tidak diizinkan mengubah data atau status akun OWNER.",
      );
    }
    if (input.role === "OWNER" && auth.role !== "OWNER") {
      throw new ForbiddenError(
        "Hanya OWNER yang dapat menetapkan peran OWNER.",
      );
    }

    // Cegah self-lockout
    if (target.userId === auth.user.id && !input.isActive) {
      throw new AppError(
        "Anda tidak dapat menonaktifkan akun Anda sendiri.",
        400,
      );
    }

    // Pastikan selalu ada minimal 1 OWNER aktif
    if (
      target.role === "OWNER" &&
      target.isActive &&
      (input.role !== "OWNER" || !input.isActive)
    ) {
      const activeOwners = await settingsRepository.countActiveOwners(
        auth.tenant.id,
      );
      if (activeOwners <= 1) {
        throw new AppError(
          "Toko wajib memiliki minimal satu akun OWNER yang aktif.",
          400,
        );
      }
    }

    const requiresStore =
      input.role === "CASHIER" || input.role === "STOCK_KEEPER";
    const assignedStoreId = input.defaultStoreId ?? null;

    if (requiresStore && !assignedStoreId) {
      throw new AppError(
        "Peran CASHIER dan STOCK_KEEPER wajib ditugaskan ke salah satu cabang aktif.",
        400,
      );
    }

    if (assignedStoreId) {
      const store = await settingsRepository.findStoreById(
        auth.tenant.id,
        assignedStoreId,
      );
      if (!store || !store.isActive) {
        throw new AppError(
          "Cabang penugasan tidak ditemukan atau sedang nonaktif.",
          400,
        );
      }
    }

    const isMultiTenantUser = target.user._count.memberships > 1;
    let passwordHash: string | undefined;

    if (input.newPassword && input.newPassword.length > 0) {
      if (target.userId === auth.user.id) {
        throw new AppError(
          "Untuk mengubah kata sandi akun Anda sendiri, gunakan menu Ganti Kata Sandi.",
          400,
          "SELF_PASSWORD_RESET_FORBIDDEN",
        );
      }
      if (isMultiTenantUser) {
        throw new ForbiddenError(
          "Kata sandi akun yang tergabung di beberapa toko tidak dapat direset dari sini.",
        );
      }
      passwordHash = await bcrypt.hash(input.newPassword, 10);
    }

    let pinHashUpdate: string | null | undefined = undefined;
    const isNextSupervisorRole =
      input.role === "OWNER" || input.role === "ADMIN";
    if (!isNextSupervisorRole) {
      // Hapus PIN supervisor otomatis jika peran diturunkan menjadi CASHIER / STOCK_KEEPER
      pinHashUpdate = null;
    } else if (input.clearSupervisorPin) {
      pinHashUpdate = null;
    } else if (input.supervisorPin && input.supervisorPin.trim().length === 6) {
      pinHashUpdate = await bcrypt.hash(input.supervisorPin.trim(), 10);
    }

    return settingsRepository.updateStaffMember({
      tenantId: auth.tenant.id,
      activeStoreId: auth.store.id,
      memberId: target.id,
      userId: target.userId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      role: input.role,
      defaultStoreId: assignedStoreId,
      isActive: input.isActive,
      passwordHash,
      pinHashUpdate,
      canUpdateUserProfile: !isMultiTenantUser,
      ipAddress,
    });
  },
};
