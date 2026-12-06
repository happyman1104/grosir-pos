import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { buildIndonesianPhoneVariants } from "@/features/consumer/schemas";
import { evaluateVoucherDiscount } from "@/features/loyalty/calculations";
import type {
  SavePromoVoucherInput,
  UpdateLoyaltySettingsInput,
  ValidateVoucherInput,
} from "@/features/loyalty/schemas";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, nowUtc } from "@/lib/date";
import { AppError, NotFoundError } from "@/lib/errors";
import type { LoyaltyEntryType, PromoDiscountType } from "@/types/enums";
import type {
  ConsumerFavoriteProductDTO,
  ConsumerTenantLoyaltyDTO,
  LoyaltyConfigDTO,
  PromoVoucherDTO,
  PublicPromoVoucherDTO,
  VoucherValidationResultDTO,
} from "@/types/loyalty";

function serializeVoucher(v: {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discountType: string;
  discountValue: Prisma.Decimal;
  maxDiscountAmount: Prisma.Decimal | null;
  minOrderAmount: Prisma.Decimal;
  usageLimit: number | null;
  usedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isPublic: boolean;
  isActive: boolean;
  createdAt: Date;
}): PromoVoucherDTO {
  return {
    id: v.id,
    code: v.code,
    title: v.title,
    description: v.description,
    discountType: v.discountType as PromoDiscountType,
    discountValue: v.discountValue.toFixed(2),
    maxDiscountAmount: v.maxDiscountAmount
      ? v.maxDiscountAmount.toFixed(2)
      : null,
    minOrderAmount: v.minOrderAmount.toFixed(2),
    usageLimit: v.usageLimit,
    usedCount: v.usedCount,
    startsAt: v.startsAt ? v.startsAt.toISOString() : null,
    endsAt: v.endsAt ? v.endsAt.toISOString() : null,
    startsAtJakarta: v.startsAt ? formatJakartaDateTime(v.startsAt) : null,
    endsAtJakarta: v.endsAt ? formatJakartaDateTime(v.endsAt) : null,
    isPublic: v.isPublic,
    isActive: v.isActive,
    createdAt: v.createdAt.toISOString(),
  };
}

function serializePublicVoucher(v: {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discountType: string;
  discountValue: Prisma.Decimal;
  maxDiscountAmount: Prisma.Decimal | null;
  minOrderAmount: Prisma.Decimal;
  usageLimit: number | null;
  usedCount: number;
  endsAt: Date | null;
}): PublicPromoVoucherDTO {
  return {
    id: v.id,
    code: v.code,
    title: v.title,
    description: v.description,
    discountType: v.discountType as PromoDiscountType,
    discountValue: v.discountValue.toFixed(2),
    maxDiscountAmount: v.maxDiscountAmount
      ? v.maxDiscountAmount.toFixed(2)
      : null,
    minOrderAmount: v.minOrderAmount.toFixed(2),
    remainingQuota:
      v.usageLimit !== null ? Math.max(0, v.usageLimit - v.usedCount) : null,
    endsAtJakarta: v.endsAt ? formatJakartaDateTime(v.endsAt) : null,
  };
}

function parseOptionalDate(raw: string | null | undefined, endOfDay = false): Date | null {
  const clean = raw?.trim();
  if (!clean) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return new Date(
      `${clean}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+07:00`,
    );
  }
  const d = new Date(clean);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const loyaltyRepository = {
  async listVouchersByTenant(params: {
    tenantId: string;
    status?: "ACTIVE" | "INACTIVE" | "ALL";
    search?: string;
  }): Promise<PromoVoucherDTO[]> {
    const keyword = params.search?.trim();
    const status = params.status ?? "ALL";

    const rows = await prisma.promoVoucher.findMany({
      where: {
        tenantId: params.tenantId,
        ...(status === "ACTIVE"
          ? { isActive: true }
          : status === "INACTIVE"
            ? { isActive: false }
            : {}),
        ...(keyword
          ? {
              OR: [
                { code: { contains: keyword } },
                { title: { contains: keyword } },
                { description: { contains: keyword } },
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      take: 150,
    });

    return rows.map(serializeVoucher);
  },

  async listPublicActiveVouchers(
    tenantId: string,
  ): Promise<PublicPromoVoucherDTO[]> {
    const now = nowUtc();
    const rows = await prisma.promoVoucher.findMany({
      where: {
        tenantId,
        isActive: true,
        isPublic: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
        ],
      },
      orderBy: [{ createdAt: "desc" }],
      take: 12,
    });

    return rows
      .filter((v) => v.usageLimit === null || v.usedCount < v.usageLimit)
      .map(serializePublicVoucher);
  },

  async createVoucher(params: {
    tenantId: string;
    storeId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
    input: SavePromoVoucherInput;
  }): Promise<PromoVoucherDTO> {
    const code = params.input.code.trim().toUpperCase();
    const usageLimit =
      params.input.usageLimit === "" ||
      params.input.usageLimit === null ||
      params.input.usageLimit === undefined
        ? null
        : Number(params.input.usageLimit);

    try {
      const created = await prisma.$transaction(async (tx) => {
        const voucher = await tx.promoVoucher.create({
          data: {
            tenantId: params.tenantId,
            code,
            title: params.input.title.trim(),
            description: params.input.description?.trim() || null,
            discountType: params.input.discountType,
            discountValue: new Decimal(params.input.discountValue).toFixed(2),
            maxDiscountAmount: params.input.maxDiscountAmount?.trim()
              ? new Decimal(params.input.maxDiscountAmount).toFixed(2)
              : null,
            minOrderAmount: new Decimal(
              params.input.minOrderAmount || "0",
            ).toFixed(2),
            usageLimit,
            startsAt: parseOptionalDate(params.input.startsAt, false),
            endsAt: parseOptionalDate(params.input.endsAt, true),
            isPublic: params.input.isPublic ?? true,
            isActive: params.input.isActive ?? true,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: params.tenantId,
            storeId: params.storeId,
            actorUserId: params.actorUserId,
            deviceId: params.deviceId,
            action: "PROMO_VOUCHER_CREATED",
            entityType: "PROMO_VOUCHER",
            entityId: voucher.id,
            metadata: JSON.stringify({
              code: voucher.code,
              discountType: voucher.discountType,
              discountValue: voucher.discountValue.toFixed(2),
            }),
            ipAddress: params.ipAddress ?? null,
          },
        });

        return voucher;
      });

      return serializeVoucher(created);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          `Kode voucher "${code}" sudah terdaftar pada toko ini.`,
          409,
        );
      }
      throw error;
    }
  },

  async updateVoucher(params: {
    tenantId: string;
    storeId: string;
    voucherId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
    input: Partial<SavePromoVoucherInput>;
  }): Promise<PromoVoucherDTO> {
    const existing = await prisma.promoVoucher.findFirst({
      where: { id: params.voucherId, tenantId: params.tenantId },
    });
    if (!existing) {
      throw new NotFoundError("Voucher promo tidak ditemukan.");
    }

    const nextCode = params.input.code?.trim()
      ? params.input.code.trim().toUpperCase()
      : existing.code;

    const usageLimitPatch =
      params.input.usageLimit === undefined
        ? {}
        : {
            usageLimit:
              params.input.usageLimit === "" || params.input.usageLimit === null
                ? null
                : Number(params.input.usageLimit),
          };

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const voucher = await tx.promoVoucher.update({
          where: { id: existing.id },
          data: {
            code: nextCode,
            ...(params.input.title !== undefined
              ? { title: params.input.title.trim() }
              : {}),
            ...(params.input.description !== undefined
              ? { description: params.input.description?.trim() || null }
              : {}),
            ...(params.input.discountType !== undefined
              ? { discountType: params.input.discountType }
              : {}),
            ...(params.input.discountValue !== undefined
              ? {
                  discountValue: new Decimal(
                    params.input.discountValue,
                  ).toFixed(2),
                }
              : {}),
            ...(params.input.maxDiscountAmount !== undefined
              ? {
                  maxDiscountAmount: params.input.maxDiscountAmount?.trim()
                    ? new Decimal(params.input.maxDiscountAmount).toFixed(2)
                    : null,
                }
              : {}),
            ...(params.input.minOrderAmount !== undefined
              ? {
                  minOrderAmount: new Decimal(
                    params.input.minOrderAmount || "0",
                  ).toFixed(2),
                }
              : {}),
            ...usageLimitPatch,
            ...(params.input.startsAt !== undefined
              ? { startsAt: parseOptionalDate(params.input.startsAt, false) }
              : {}),
            ...(params.input.endsAt !== undefined
              ? { endsAt: parseOptionalDate(params.input.endsAt, true) }
              : {}),
            ...(params.input.isPublic !== undefined
              ? { isPublic: params.input.isPublic }
              : {}),
            ...(params.input.isActive !== undefined
              ? { isActive: params.input.isActive }
              : {}),
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: params.tenantId,
            storeId: params.storeId,
            actorUserId: params.actorUserId,
            deviceId: params.deviceId,
            action: "PROMO_VOUCHER_UPDATED",
            entityType: "PROMO_VOUCHER",
            entityId: voucher.id,
            metadata: JSON.stringify({
              code: voucher.code,
              isActive: voucher.isActive,
            }),
            ipAddress: params.ipAddress ?? null,
          },
        });

        return voucher;
      });

      return serializeVoucher(updated);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          `Kode voucher "${nextCode}" sudah digunakan pada toko ini.`,
          409,
        );
      }
      throw error;
    }
  },

  async validatePublicVoucher(
    tenantSlug: string,
    input: ValidateVoucherInput,
  ): Promise<VoucherValidationResultDTO> {
    const tenant = await prisma.tenant.findFirst({
      where: { slug: tenantSlug.trim().toLowerCase(), isActive: true },
      select: { id: true },
    });
    if (!tenant) {
      throw new NotFoundError("Toko tidak ditemukan.");
    }

    const code = input.code.trim().toUpperCase();
    const voucher = await prisma.promoVoucher.findUnique({
      where: {
        tenantId_code: {
          tenantId: tenant.id,
          code,
        },
      },
    });

    if (!voucher) {
      return {
        valid: false,
        voucher: null,
        discountAmount: "0.00",
        message: `Kode voucher "${code}" tidak ditemukan.`,
      };
    }

    const evalRes = evaluateVoucherDiscount({
      voucher: {
        code: voucher.code,
        discountType: voucher.discountType as PromoDiscountType,
        discountValue: voucher.discountValue.toString(),
        maxDiscountAmount: voucher.maxDiscountAmount
          ? voucher.maxDiscountAmount.toString()
          : null,
        minOrderAmount: voucher.minOrderAmount.toString(),
        usageLimit: voucher.usageLimit,
        usedCount: voucher.usedCount,
        startsAt: voucher.startsAt,
        endsAt: voucher.endsAt,
        isActive: voucher.isActive,
      },
      subtotal: input.subtotal,
      deliveryFee: input.deliveryFee,
      fulfillmentType: input.fulfillmentType,
      now: nowUtc(),
    });

    if (!evalRes.valid) {
      return {
        valid: false,
        voucher: null,
        discountAmount: "0.00",
        message: evalRes.reason ?? "Voucher tidak memenuhi syarat.",
      };
    }

    return {
      valid: true,
      voucher: serializePublicVoucher(voucher),
      discountAmount: evalRes.discountAmount.toFixed(2),
      message: `Voucher "${voucher.code}" diterapkan (hemat Rp ${Number(evalRes.discountAmount.toFixed(0)).toLocaleString("id-ID")}).`,
    };
  },

  async getLoyaltyConfig(tenantId: string): Promise<LoyaltyConfigDTO> {
    const tenant = await prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: {
        loyaltyEnabled: true,
        loyaltyEarnRateAmount: true,
        loyaltyPointValue: true,
      },
    });
    return {
      loyaltyEnabled: tenant.loyaltyEnabled,
      loyaltyEarnRateAmount: tenant.loyaltyEarnRateAmount.toFixed(2),
      loyaltyPointValue: tenant.loyaltyPointValue.toFixed(2),
    };
  },

  async updateLoyaltyConfig(params: {
    tenantId: string;
    storeId: string;
    actorUserId: string;
    deviceId: string | null;
    ipAddress?: string | null;
    input: UpdateLoyaltySettingsInput;
  }): Promise<LoyaltyConfigDTO> {
    const updated = await prisma.$transaction(async (tx) => {
      const t = await tx.tenant.update({
        where: { id: params.tenantId },
        data: {
          loyaltyEnabled: params.input.loyaltyEnabled,
          loyaltyEarnRateAmount: new Decimal(
            params.input.loyaltyEarnRateAmount,
          ).toFixed(2),
          loyaltyPointValue: new Decimal(
            params.input.loyaltyPointValue,
          ).toFixed(2),
        },
        select: {
          loyaltyEnabled: true,
          loyaltyEarnRateAmount: true,
          loyaltyPointValue: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: params.tenantId,
          storeId: params.storeId,
          actorUserId: params.actorUserId,
          deviceId: params.deviceId,
          action: "LOYALTY_SETTINGS_UPDATED",
          entityType: "TENANT",
          entityId: params.tenantId,
          metadata: JSON.stringify({
            loyaltyEnabled: t.loyaltyEnabled,
            loyaltyEarnRateAmount: t.loyaltyEarnRateAmount.toFixed(2),
            loyaltyPointValue: t.loyaltyPointValue.toFixed(2),
          }),
          ipAddress: params.ipAddress ?? null,
        },
      });

      return t;
    });

    return {
      loyaltyEnabled: updated.loyaltyEnabled,
      loyaltyEarnRateAmount: updated.loyaltyEarnRateAmount.toFixed(2),
      loyaltyPointValue: updated.loyaltyPointValue.toFixed(2),
    };
  },

  async recordLoyaltyPointDeltaInTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      customerId: string;
      entryType: LoyaltyEntryType;
      pointsDelta: number;
      referenceType: "SALE" | "ONLINE_ORDER" | "MANUAL";
      referenceId?: string | null;
      notes?: string | null;
    },
  ): Promise<number> {
    if (params.pointsDelta === 0) return 0;

    const customer = await tx.customer.findFirst({
      where: { id: params.customerId, tenantId: params.tenantId },
      select: { id: true, loyaltyPoints: true },
    });
    if (!customer) return 0;

    const nextBalance = Math.max(0, customer.loyaltyPoints + params.pointsDelta);
    const actualDelta = nextBalance - customer.loyaltyPoints;
    if (actualDelta === 0) return nextBalance;

    await tx.customer.update({
      where: { id: customer.id },
      data: {
        loyaltyPoints: nextBalance,
        version: { increment: 1 },
      },
    });

    await tx.loyaltyPointLedger.create({
      data: {
        tenantId: params.tenantId,
        customerId: customer.id,
        entryType: params.entryType,
        pointsDelta: actualDelta,
        balanceAfter: nextBalance,
        referenceType: params.referenceType,
        referenceId: params.referenceId ?? null,
        notes: params.notes ?? null,
      },
    });

    return nextBalance;
  },

  async getConsumerLoyaltySummaries(params: {
    consumerPhone: string;
    tenantSlug?: string;
  }): Promise<ConsumerTenantLoyaltyDTO[]> {
    const variants = buildIndonesianPhoneVariants(params.consumerPhone);
    if (variants.length === 0) return [];

    if (params.tenantSlug) {
      const tenant = await prisma.tenant.findFirst({
        where: {
          slug: params.tenantSlug.trim().toLowerCase(),
          isActive: true,
        },
        select: {
          id: true,
          slug: true,
          name: true,
          loyaltyEnabled: true,
          loyaltyEarnRateAmount: true,
          loyaltyPointValue: true,
        },
      });
      if (!tenant) return [];

      const customer = await prisma.customer.findFirst({
        where: {
          tenantId: tenant.id,
          phoneWhatsapp: { in: variants },
        },
        select: { loyaltyPoints: true },
      });
      const pts = customer?.loyaltyPoints ?? 0;
      const est = new Decimal(tenant.loyaltyPointValue.toString())
        .mul(pts)
        .toDecimalPlaces(2);

      return [
        {
          tenantId: tenant.id,
          tenantSlug: tenant.slug,
          tenantName: tenant.name,
          loyaltyEnabled: tenant.loyaltyEnabled,
          loyaltyEarnRateAmount: tenant.loyaltyEarnRateAmount.toFixed(2),
          loyaltyPointValue: tenant.loyaltyPointValue.toFixed(2),
          pointsBalance: pts,
          estimatedValueRupiah: est.toFixed(2),
        },
      ];
    }

    const customers = await prisma.customer.findMany({
      where: {
        phoneWhatsapp: { in: variants },
        tenant: { isActive: true },
      },
      include: {
        tenant: {
          select: {
            id: true,
            slug: true,
            name: true,
            loyaltyEnabled: true,
            loyaltyEarnRateAmount: true,
            loyaltyPointValue: true,
          },
        },
      },
      orderBy: [{ loyaltyPoints: "desc" }],
    });

    return customers.map((c) => {
      const est = new Decimal(c.tenant.loyaltyPointValue.toString())
        .mul(c.loyaltyPoints)
        .toDecimalPlaces(2);
      return {
        tenantId: c.tenant.id,
        tenantSlug: c.tenant.slug,
        tenantName: c.tenant.name,
        loyaltyEnabled: c.tenant.loyaltyEnabled,
        loyaltyEarnRateAmount: c.tenant.loyaltyEarnRateAmount.toFixed(2),
        loyaltyPointValue: c.tenant.loyaltyPointValue.toFixed(2),
        pointsBalance: c.loyaltyPoints,
        estimatedValueRupiah: est.toFixed(2),
      };
    });
  },

  async listConsumerFavorites(params: {
    consumerAccountId: string;
    tenantSlug?: string;
  }): Promise<ConsumerFavoriteProductDTO[]> {
    const rows = await prisma.consumerFavorite.findMany({
      where: {
        consumerAccountId: params.consumerAccountId,
        ...(params.tenantSlug
          ? { tenant: { slug: params.tenantSlug.trim().toLowerCase() } }
          : {}),
        product: { isActive: true, isOnlineVisible: true },
      },
      include: {
        tenant: { select: { id: true, slug: true, name: true } },
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            category: true,
            imageUrl: true,
            baseUnit: true,
            baseSellPrice: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    });

    return rows.map((r) => ({
      productId: r.product.id,
      tenantId: r.tenant.id,
      tenantSlug: r.tenant.slug,
      tenantName: r.tenant.name,
      sku: r.product.sku,
      name: r.product.name,
      category: r.product.category,
      imageUrl: r.product.imageUrl,
      baseUnit: r.product.baseUnit,
      baseSellPrice: r.product.baseSellPrice.toFixed(2),
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async toggleConsumerFavorite(params: {
    consumerAccountId: string;
    tenantSlug: string;
    productId: string;
  }): Promise<{ isFavorited: boolean }> {
    const tenant = await prisma.tenant.findFirst({
      where: { slug: params.tenantSlug.trim().toLowerCase(), isActive: true },
      select: { id: true },
    });
    if (!tenant) {
      throw new NotFoundError("Toko tidak ditemukan.");
    }

    const product = await prisma.product.findFirst({
      where: {
        id: params.productId,
        tenantId: tenant.id,
        isActive: true,
        isOnlineVisible: true,
      },
      select: { id: true },
    });
    if (!product) {
      throw new NotFoundError("Produk tidak ditemukan pada etalase toko ini.");
    }

    const existing = await prisma.consumerFavorite.findUnique({
      where: {
        consumerAccountId_tenantId_productId: {
          consumerAccountId: params.consumerAccountId,
          tenantId: tenant.id,
          productId: product.id,
        },
      },
      select: { id: true },
    });

    if (existing) {
      await prisma.consumerFavorite.delete({ where: { id: existing.id } });
      return { isFavorited: false };
    }

    await prisma.consumerFavorite.create({
      data: {
        consumerAccountId: params.consumerAccountId,
        tenantId: tenant.id,
        productId: product.id,
      },
    });
    return { isFavorited: true };
  },
};
