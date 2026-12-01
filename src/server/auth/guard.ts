import { prisma } from "@/infrastructure/database/prisma";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import type { SafeTenantMembership, VerifiedAuthContext } from "@/types/auth";
import type { TenantRole } from "@/types/enums";
import { getSessionFromCookie } from "./cookies";

export interface RequireAuthOptions {
  allowedRoles?: readonly TenantRole[];
  requireDevice?: boolean;
}

/**
 * Memverifikasi sesi cookie sekaligus memastikan user, tenant, membership,
 * outlet, dan perangkat masih aktif di database (mencegah spoofing & sesi kadaluarsa).
 */
export async function getVerifiedAuthContext(): Promise<VerifiedAuthContext | null> {
  const session = await getSessionFromCookie();
  if (!session) {
    return null;
  }

  const user = await prisma.appUser.findUnique({
    where: { id: session.userId },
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

  if (!user || !user.isActive) {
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

  const accessibleStores =
    !canSwitchStore && currentMembership.defaultStoreId
      ? tenantStores.filter((s) => s.id === currentMembership.defaultStoreId)
      : tenantStores;

  const activeStore = accessibleStores.find((s) => s.id === session.storeId);
  if (!activeStore) {
    return null;
  }

  let verifiedDevice = null;
  if (session.deviceId) {
    const device = await prisma.device.findFirst({
      where: {
        id: session.deviceId,
        tenantId: currentMembership.tenantId,
        storeId: activeStore.id,
        isActive: true,
      },
    });

    if (device) {
      verifiedDevice = {
        id: device.id,
        storeId: device.storeId,
        deviceCode: device.deviceCode,
        deviceName: device.deviceName,
        lastSeenAt: device.lastSeenAt ? device.lastSeenAt.toISOString() : null,
        isActive: device.isActive,
      };
    }
  }

  const memberships: SafeTenantMembership[] = activeMemberships.map((m) => {
    const mRole = m.role as TenantRole;
    const mCanSwitch = mRole === "OWNER" || mRole === "ADMIN";
    const mStores =
      !mCanSwitch && m.defaultStoreId
        ? m.tenant.stores.filter((s) => s.id === m.defaultStoreId)
        : m.tenant.stores;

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
    },
    store: {
      id: activeStore.id,
      code: activeStore.code,
      name: activeStore.name,
      phone: activeStore.phone,
      address: activeStore.address,
      isMain: activeStore.isMain,
    },
    device: verifiedDevice,
    role,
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
