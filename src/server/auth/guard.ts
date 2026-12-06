import { prisma } from "@/infrastructure/database/prisma";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import type { SafeTenantMembership, VerifiedAuthContext } from "@/types/auth";
import type { TenantRole } from "@/types/enums";
import { getSessionFromCookie } from "./cookies";

export interface RequireAuthOptions {
  allowedRoles?: readonly TenantRole[];
  requireDevice?: boolean;
}

export interface LightweightStoreAuthContext {
  userId: string;
  tenantId: string;
  storeId: string;
  role: TenantRole;
}

/**
 * Verifikasi sesi super ringan khusus untuk endpoint polling frekuensi tinggi
 * (misalnya /api/store/alerts-summary). Tetap memvalidasi user aktif, tokenVersion,
 * keanggotaan tenant, dan hak akses cabang tanpa menarik seluruh kolom profil & daftar cabang.
 */
export async function getLightweightStoreAuth(): Promise<LightweightStoreAuthContext | null> {
  const session = await getSessionFromCookie();
  if (!session) {
    return null;
  }

  const [user, store] = await Promise.all([
    prisma.appUser.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        isActive: true,
        tokenVersion: true,
        memberships: {
          where: { tenantId: session.tenantId, isActive: true },
          take: 1,
          select: {
            role: true,
            defaultStoreId: true,
            tenant: { select: { isActive: true } },
          },
        },
      },
    }),
    prisma.store.findFirst({
      where: {
        id: session.storeId,
        tenantId: session.tenantId,
        isActive: true,
      },
      select: { id: true },
    }),
  ]);

  if (!user || !user.isActive || !store) {
    return null;
  }

  if ((session.tokenVersion ?? 1) !== user.tokenVersion) {
    return null;
  }

  const membership = user.memberships[0];
  if (!membership || !membership.tenant.isActive) {
    return null;
  }

  const role = membership.role as TenantRole;
  const canSwitchStore = role === "OWNER" || role === "ADMIN";
  if (!canSwitchStore && membership.defaultStoreId !== store.id) {
    return null;
  }

  return {
    userId: user.id,
    tenantId: session.tenantId,
    storeId: store.id,
    role,
  };
}

export async function requireLightweightStoreAuth(
  options?: Pick<RequireAuthOptions, "allowedRoles">,
): Promise<LightweightStoreAuthContext> {
  const context = await getLightweightStoreAuth();
  if (!context) {
    throw new UnauthorizedError();
  }
  if (options?.allowedRoles && !options.allowedRoles.includes(context.role)) {
    throw new ForbiddenError(
      `Peran ${context.role} tidak diizinkan mengakses fitur ini.`,
    );
  }
  return context;
}

/**
 * Memverifikasi sesi cookie sekaligus memastikan user, tenant, membership,
 * outlet, dan perangkat masih aktif di database (mencegah spoofing & sesi kadaluarsa).
 * Query user dan perangkat dijalankan paralel dengan select kolom minimal.
 */
export async function getVerifiedAuthContext(): Promise<VerifiedAuthContext | null> {
  const session = await getSessionFromCookie();
  if (!session) {
    return null;
  }

  const [user, device] = await Promise.all([
    prisma.appUser.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
        tokenVersion: true,
        memberships: {
          where: { isActive: true },
          select: {
            tenantId: true,
            role: true,
            defaultStoreId: true,
            pinHash: true,
            tenant: {
              select: {
                id: true,
                name: true,
                slug: true,
                businessType: true,
                stockPolicy: true,
                tagline: true,
                phone: true,
                address: true,
                receiptFooter: true,
                showStoreContactOnReceipt: true,
                taxEnabled: true,
                taxRatePct: true,
                cashierMaxDiscountPct: true,
                isActive: true,
                stores: {
                  where: { isActive: true },
                  orderBy: [{ isMain: "desc" }, { code: "asc" }],
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    phone: true,
                    address: true,
                    isMain: true,
                    isOnlineEnabled: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
    session.deviceId
      ? prisma.device.findFirst({
          where: {
            id: session.deviceId,
            tenantId: session.tenantId,
            storeId: session.storeId,
            isActive: true,
          },
          select: {
            id: true,
            storeId: true,
            deviceCode: true,
            deviceName: true,
            lastSeenAt: true,
            isActive: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (!user || !user.isActive) {
    return null;
  }

  // Revokasi sesi otomatis jika kata sandi akun sudah diubah atau direset
  if ((session.tokenVersion ?? 1) !== user.tokenVersion) {
    return null;
  }

  const activeMemberships = user.memberships.filter((m) => m.tenant.isActive);
  const currentMembership = activeMemberships.find(
    (m) => m.tenantId === session.tenantId,
  );

  if (!currentMembership) {
    return null;
  }

  const role = currentMembership.role as TenantRole;
  const tenantStores = currentMembership.tenant.stores;
  const canSwitchStore = role === "OWNER" || role === "ADMIN";

  // Fail-closed: peran non-manajer tanpa defaultStoreId aktif tidak mendapat akses cabang apa pun
  const accessibleStores = canSwitchStore
    ? tenantStores
    : currentMembership.defaultStoreId
      ? tenantStores.filter((s) => s.id === currentMembership.defaultStoreId)
      : [];

  const activeStore = accessibleStores.find((s) => s.id === session.storeId);
  if (!activeStore) {
    return null;
  }

  const verifiedDevice = device
    ? {
        id: device.id,
        storeId: device.storeId,
        deviceCode: device.deviceCode,
        deviceName: device.deviceName,
        lastSeenAt: device.lastSeenAt ? device.lastSeenAt.toISOString() : null,
        isActive: device.isActive,
      }
    : null;

  const memberships: SafeTenantMembership[] = activeMemberships.map((m) => {
    const mRole = m.role as TenantRole;
    const mCanSwitch = mRole === "OWNER" || mRole === "ADMIN";
    const mStores = mCanSwitch
      ? m.tenant.stores
      : m.defaultStoreId
        ? m.tenant.stores.filter((s) => s.id === m.defaultStoreId)
        : [];

    return {
      tenantId: m.tenant.id,
      tenantName: m.tenant.name,
      tenantSlug: m.tenant.slug,
      role: mRole,
      defaultStoreId: m.defaultStoreId,
      stores: mStores.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        phone: s.phone,
        address: s.address,
        isMain: s.isMain,
        isOnlineEnabled: s.isOnlineEnabled,
      })),
    };
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
    },
    tenant: {
      id: currentMembership.tenant.id,
      name: currentMembership.tenant.name,
      slug: currentMembership.tenant.slug,
      businessType: currentMembership.tenant.businessType,
      stockPolicy: currentMembership.tenant.stockPolicy,
      tagline: currentMembership.tenant.tagline,
      phone: currentMembership.tenant.phone,
      address: currentMembership.tenant.address,
      receiptFooter: currentMembership.tenant.receiptFooter,
      showStoreContactOnReceipt:
        currentMembership.tenant.showStoreContactOnReceipt,
      taxEnabled: currentMembership.tenant.taxEnabled,
      taxRatePct: currentMembership.tenant.taxRatePct.toFixed(2),
      cashierMaxDiscountPct:
        currentMembership.tenant.cashierMaxDiscountPct.toFixed(2),
    },
    store: {
      id: activeStore.id,
      code: activeStore.code,
      name: activeStore.name,
      phone: activeStore.phone,
      address: activeStore.address,
      isMain: activeStore.isMain,
      isOnlineEnabled: activeStore.isOnlineEnabled,
    },
    device: verifiedDevice,
    role,
    hasSupervisorPin: Boolean(currentMembership.pinHash),
    canSwitchStore,
    availableStores: accessibleStores.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      phone: s.phone,
      address: s.address,
      isMain: s.isMain,
    })),
    memberships,
  };
}

export async function requireAuthContext(
  options?: RequireAuthOptions,
): Promise<VerifiedAuthContext> {
  const context = await getVerifiedAuthContext();
  if (!context) {
    throw new UnauthorizedError();
  }

  if (options?.allowedRoles && !options.allowedRoles.includes(context.role)) {
    throw new ForbiddenError(
      `Peran ${context.role} tidak diizinkan mengakses fitur ini.`,
    );
  }

  if (options?.requireDevice && !context.device) {
    throw new ForbiddenError(
      "Perangkat kasir belum terdaftar atau belum diikat pada terminal ini.",
    );
  }

  return context;
}
