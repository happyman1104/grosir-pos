import { randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { buildIndonesianPhoneVariants } from "@/features/consumer/schemas";
import {
  convertToBaseQty,
  resolveEffectiveUnitPrice,
} from "@/features/inventory/pricing";
import {
  calculateEarnedLoyaltyPoints,
  calculateLoyaltyRedemption,
  evaluateVoucherDiscount,
} from "@/features/loyalty/calculations";
import {
  computeAvailableOnlineQty,
  formatStockQtyDisplay,
  isValidOrderStatusTransition,
  maskCustomerName,
  maskDeliveryAddress,
  maskPhoneNumber,
  normalizeWhatsappNumber,
  resolveStoreWhatsapp,
} from "@/features/o2o/calculations";
import {
  calculateHaversineDistanceKm,
  computeDistanceDeliveryFee,
  isValidGeoPoint,
  parseCoordinateValue,
} from "@/features/o2o/geo";
import { prisma } from "@/infrastructure/database/prisma";
import {
  formatJakartaDateTime,
  getJakartaDateSegment,
  nowUtc,
} from "@/lib/date";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { OptimisticLockError, runWithTransactionRetry } from "@/lib/retry";
import {
  createDigitalPaymentCharge,
  resolveDigitalPaymentChannel,
} from "@/server/payments/gateway";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";
import {
  paymentRepository,
  serializePaymentTransaction,
} from "@/server/repositories/payment.repository";
import { shiftRepository } from "@/server/repositories/shift.repository";
import type {
  BusinessType,
  DigitalPaymentChannel,
  FulfillmentType,
  OnlineOrderStatus,
  OnlinePaymentStatus,
  PaymentMethod,
  PromoDiscountType,
} from "@/types/enums";
import type {
  OnlineOrderDTO,
  OnlineOrderListStatsDTO,
  PublicProductDTO,
  PublicShopDirectoryItemDTO,
  PublicShopDirectoryResponseDTO,
  PublicStoreOptionDTO,
  PublicStorefrontResponseDTO,
} from "@/types/o2o";

export const ONLINE_ORDER_INCLUDE = {
  tenant: {
    select: {
      name: true,
      slug: true,
      phone: true,
      loyaltyEnabled: true,
      loyaltyEarnRateAmount: true,
    },
  },
  promoVoucher: {
    select: {
      id: true,
      discountType: true,
    },
  },
  store: {
    select: {
      id: true,
      code: true,
      name: true,
      phone: true,
      address: true,
      onlineWhatsapp: true,
      onlinePaymentNotes: true,
    },
  },
  handledByUser: {
    select: {
      fullName: true,
    },
  },
  sale: {
    select: {
      id: true,
      receiptNumber: true,
    },
  },
  review: true,
  paymentTransactions: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
  items: {
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.OnlineOrderInclude;

const ORDER_INCLUDE = ONLINE_ORDER_INCLUDE;

type OnlineOrderWithRelations = Prisma.OnlineOrderGetPayload<{
  include: typeof ORDER_INCLUDE;
}>;

const ORDER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateRandomOrderTag(length = 4): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ORDER_CODE_ALPHABET[bytes[i] % ORDER_CODE_ALPHABET.length];
  }
  return out;
}

function tokensEqual(a: string | null | undefined, b: string): boolean {
  if (!a) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function generatePublicToken(): string {
  return randomBytes(16).toString("hex");
}

function serializeStoreOption(store: {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  latitude: Prisma.Decimal | null;
  longitude: Prisma.Decimal | null;
  isMain: boolean;
  isOnlineEnabled: boolean;
  onlineDeliveryEnabled: boolean;
  onlinePickupEnabled: boolean;
  deliveryFee: Prisma.Decimal;
  deliveryFeePerKm: Prisma.Decimal;
  maxDeliveryRadiusKm: Prisma.Decimal | null;
  minOrderAmount: Prisma.Decimal;
  freeDeliveryMinAmount: Prisma.Decimal | null;
  onlineWhatsapp: string | null;
  onlinePaymentNotes: string | null;
}): PublicStoreOptionDTO {
  return {
    id: store.id,
    code: store.code,
    name: store.name,
    phone: store.phone,
    address: store.address,
    latitude: store.latitude ? store.latitude.toFixed(7) : null,
    longitude: store.longitude ? store.longitude.toFixed(7) : null,
    isMain: store.isMain,
    isOnlineEnabled: store.isOnlineEnabled,
    onlineDeliveryEnabled: store.onlineDeliveryEnabled,
    onlinePickupEnabled: store.onlinePickupEnabled,
    deliveryFee: store.deliveryFee.toFixed(2),
    deliveryFeePerKm: store.deliveryFeePerKm.toFixed(2),
    maxDeliveryRadiusKm: store.maxDeliveryRadiusKm
      ? store.maxDeliveryRadiusKm.toFixed(2)
      : null,
    minOrderAmount: store.minOrderAmount.toFixed(2),
    freeDeliveryMinAmount: store.freeDeliveryMinAmount
      ? store.freeDeliveryMinAmount.toFixed(2)
      : null,
    onlineWhatsapp: store.onlineWhatsapp,
    onlinePaymentNotes: store.onlinePaymentNotes,
  };
}

export function serializeOnlineOrder(
  order: OnlineOrderWithRelations,
  options?: {
    includePublicToken?: boolean;
    maskSensitive?: boolean;
    canConsumerCancel?: boolean;
  },
): OnlineOrderDTO {
  const storeWa = resolveStoreWhatsapp({
    storeOnlineWhatsapp: order.store.onlineWhatsapp,
    storePhone: order.store.phone,
    tenantPhone: order.tenant.phone,
  }).raw;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    ...(options?.includePublicToken ? { publicToken: order.publicToken } : {}),
    status: order.status as OnlineOrderStatus,
    fulfillmentType: order.fulfillmentType as FulfillmentType,
    paymentMethod: order.paymentMethod as PaymentMethod,
    paymentChannel: (order.paymentChannel as DigitalPaymentChannel | null) ?? null,
    paymentStatus: order.paymentStatus as OnlinePaymentStatus,
    paymentReference: options?.maskSensitive ? null : order.paymentReference,
    paymentExpiresAt: order.paymentExpiresAt
      ? order.paymentExpiresAt.toISOString()
      : null,
    paymentExpiresAtJakarta: order.paymentExpiresAt
      ? formatJakartaDateTime(order.paymentExpiresAt)
      : null,
    activePayment: order.paymentTransactions?.[0]
      ? serializePaymentTransaction(order.paymentTransactions[0], {
          maskSensitive: options?.maskSensitive,
        })
      : null,
    storeId: order.storeId,
    storeCode: order.store.code,
    storeName: order.store.name,
    storeAddress: order.store.address,
    storeWhatsapp: storeWa,
    storePaymentNotes: order.store.onlinePaymentNotes,
    tenantName: order.tenant.name,
    tenantSlug: order.tenant.slug,
    customerId: order.customerId,
    customerName: options?.maskSensitive
      ? maskCustomerName(order.customerName)
      : order.customerName,
    customerPhone: options?.maskSensitive
      ? maskPhoneNumber(order.customerPhone)
      : order.customerPhone,
    deliveryAddress: options?.maskSensitive
      ? maskDeliveryAddress(order.deliveryAddress)
      : order.deliveryAddress,
    deliveryLatitude:
      !options?.maskSensitive && order.deliveryLatitude
        ? order.deliveryLatitude.toFixed(7)
        : null,
    deliveryLongitude:
      !options?.maskSensitive && order.deliveryLongitude
        ? order.deliveryLongitude.toFixed(7)
        : null,
    deliveryDistanceKm: order.deliveryDistanceKm
      ? order.deliveryDistanceKm.toFixed(2)
      : null,
    deliveryNotes: options?.maskSensitive ? null : order.deliveryNotes,
    deliverySlotLabel: order.deliverySlotLabel,
    deliveryProofUrl: options?.maskSensitive ? null : order.deliveryProofUrl,
    deliveryProofAtJakarta:
      !options?.maskSensitive && order.deliveryProofAt
        ? formatJakartaDateTime(order.deliveryProofAt)
        : null,
    review: order.review
      ? {
          id: order.review.id,
          rating: order.review.rating,
          comment: order.review.comment,
          reviewerName: options?.maskSensitive
            ? maskCustomerName(order.review.reviewerName)
            : order.review.reviewerName,
          createdAt: order.review.createdAt.toISOString(),
          createdAtJakarta: formatJakartaDateTime(order.review.createdAt),
        }
      : null,
    subtotal: order.subtotal.toFixed(2),
    wholesaleSavings: order.wholesaleSavings.toFixed(2),
    voucherCode: order.voucherCode,
    voucherDiscount: order.voucherDiscount.toFixed(2),
    loyaltyPointsRedeemed: order.loyaltyPointsRedeemed,
    loyaltyDiscount: order.loyaltyDiscount.toFixed(2),
    loyaltyPointsEarned: order.loyaltyPointsEarned,
    deliveryFee: order.deliveryFee.toFixed(2),
    grandTotal: order.grandTotal.toFixed(2),
    stockReserved: order.stockReserved,
    ...(options?.canConsumerCancel !== undefined
      ? { canConsumerCancel: options.canConsumerCancel }
      : {}),
    cancelReason: order.cancelReason,
    handledByName: options?.maskSensitive
      ? null
      : (order.handledByUser?.fullName ?? null),
    linkedSaleId: options?.maskSensitive ? null : (order.sale?.id ?? null),
    linkedReceiptNumber: options?.maskSensitive
      ? null
      : (order.sale?.receiptNumber ?? null),
    createdAt: order.createdAt.toISOString(),
    createdAtJakarta: formatJakartaDateTime(order.createdAt),
    confirmedAtJakarta: order.confirmedAt
      ? formatJakartaDateTime(order.confirmedAt)
      : null,
    preparedAtJakarta: order.preparedAt
      ? formatJakartaDateTime(order.preparedAt)
      : null,
    dispatchedAtJakarta: order.dispatchedAt
      ? formatJakartaDateTime(order.dispatchedAt)
      : null,
    completedAtJakarta: order.completedAt
      ? formatJakartaDateTime(order.completedAt)
      : null,
    cancelledAtJakarta: order.cancelledAt
      ? formatJakartaDateTime(order.cancelledAt)
      : null,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productUnitId: item.productUnitId,
      productName: item.productNameSnapshot,
      sku: item.skuSnapshot,
      unitName: item.unitNameSnapshot,
      factorToBase: item.factorToBaseSnapshot.toFixed(3),
      qty: item.qty.toFixed(3),
      qtyBase: item.qtyBase.toFixed(3),
      regularUnitPrice: item.regularUnitPriceSnapshot.toFixed(2),
      unitPrice: item.unitPriceSnapshot.toFixed(2),
      appliedTierLabel: item.appliedTierLabel,
      lineTotal: item.lineTotal.toFixed(2),
    })),
  };
}

export const o2oRepository = {
  async listPublicShops(params?: {
    q?: string;
    city?: string;
  }): Promise<PublicShopDirectoryResponseDTO> {
    const keyword = params?.q?.trim().slice(0, 100).toLowerCase() ?? "";
    const cityFilter = params?.city?.trim().slice(0, 100).toLowerCase() ?? "";

    const tenants = await prisma.tenant.findMany({
      where: {
        isActive: true,
        stores: {
          some: {
            isActive: true,
            isOnlineEnabled: true,
          },
        },
      },
      include: {
        stores: {
          where: {
            isActive: true,
            isOnlineEnabled: true,
          },
          orderBy: [{ isMain: "desc" }, { code: "asc" }],
        },
        _count: {
          select: {
            products: {
              where: {
                isActive: true,
                isOnlineVisible: true,
                units: { some: { isActive: true } },
              },
            },
          },
        },
      },
      orderBy: [{ name: "asc" }],
    });

    const citySet = new Set<string>();
    const shops: PublicShopDirectoryItemDTO[] = [];

    for (const t of tenants) {
      if (t.city?.trim()) {
        citySet.add(t.city.trim());
      }

      if (cityFilter && (t.city?.trim().toLowerCase() ?? "") !== cityFilter) {
        continue;
      }

      if (keyword) {
        const matchTenant =
          t.name.toLowerCase().includes(keyword) ||
          (t.city?.toLowerCase().includes(keyword) ?? false) ||
          (t.tagline?.toLowerCase().includes(keyword) ?? false) ||
          t.stores.some((s) => s.name.toLowerCase().includes(keyword));
        if (!matchTenant) continue;
      }

      const deliveryStores = t.stores.filter((s) => s.onlineDeliveryEnabled);
      const lowestDeliveryFeeDec =
        deliveryStores.length > 0
          ? deliveryStores.reduce((min, s) => {
              const cur = new Decimal(s.deliveryFee.toString());
              return cur.lt(min) ? cur : min;
            }, new Decimal(deliveryStores[0].deliveryFee.toString()))
          : null;

      const freeDelThresholds = deliveryStores
        .map((s) => s.freeDeliveryMinAmount)
        .filter((v): v is Prisma.Decimal => v !== null && Number(v.toString()) > 0);
      const lowestFreeMinDec =
        freeDelThresholds.length > 0
          ? freeDelThresholds.reduce((min, d) => {
              const cur = new Decimal(d.toString());
              return cur.lt(min) ? cur : min;
            }, new Decimal(freeDelThresholds[0].toString()))
          : null;

      shops.push({
        id: t.id,
        name: t.name,
        slug: t.slug,
        businessType: t.businessType as BusinessType,
        tagline: t.tagline,
        city: t.city,
        operatingHours: t.operatingHours,
        productCount: t._count.products,
        lowestDeliveryFee: lowestDeliveryFeeDec
          ? lowestDeliveryFeeDec.toFixed(2)
          : null,
        lowestFreeDeliveryMin: lowestFreeMinDec
          ? lowestFreeMinDec.toFixed(2)
          : null,
        hasDelivery: t.stores.some((s) => s.onlineDeliveryEnabled),
        hasPickup: t.stores.some((s) => s.onlinePickupEnabled),
        onlineStores: t.stores.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          address: s.address,
          latitude: s.latitude ? s.latitude.toFixed(7) : null,
          longitude: s.longitude ? s.longitude.toFixed(7) : null,
          onlineDeliveryEnabled: s.onlineDeliveryEnabled,
          onlinePickupEnabled: s.onlinePickupEnabled,
          deliveryFee: s.deliveryFee.toFixed(2),
          deliveryFeePerKm: s.deliveryFeePerKm.toFixed(2),
          maxDeliveryRadiusKm: s.maxDeliveryRadiusKm
            ? s.maxDeliveryRadiusKm.toFixed(2)
            : null,
          minOrderAmount: s.minOrderAmount.toFixed(2),
          freeDeliveryMinAmount: s.freeDeliveryMinAmount
            ? s.freeDeliveryMinAmount.toFixed(2)
            : null,
        })),
      });
    }

    return {
      cities: Array.from(citySet).sort((a, b) => a.localeCompare(b)),
      shops,
    };
  },

  async getPublicStorefront(params: {
    tenantSlug: string;
    storeId?: string;
  }): Promise<PublicStorefrontResponseDTO> {
    const slug = params.tenantSlug.trim().toLowerCase();
    const tenant = await prisma.tenant.findFirst({
      where: { slug, isActive: true },
      include: {
        stores: {
          where: { isActive: true, isOnlineEnabled: true },
          orderBy: [{ isMain: "desc" }, { code: "asc" }],
        },
      },
    });

    if (!tenant) {
      throw new NotFoundError("Toko tidak ditemukan atau tidak aktif.");
    }

    if (tenant.stores.length === 0) {
      throw new NotFoundError(
        `Etalase belanja online untuk "${tenant.name}" belum diaktifkan oleh pemilik toko.`,
      );
    }

    const activeStore =
      (params.storeId
        ? tenant.stores.find((s) => s.id === params.storeId)
        : undefined) ?? tenant.stores[0];

    const productsRaw = await prisma.product.findMany({
      where: {
        tenantId: tenant.id,
        isActive: true,
        isOnlineVisible: true,
      },
      include: {
        units: {
          where: { isActive: true },
        },
        priceTiers: {
          where: {
            isActive: true,
            OR: [{ storeId: null }, { storeId: activeStore.id }],
          },
        },
        stockBalances: {
          where: { storeId: activeStore.id },
        },
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });

    const categorySet = new Set<string>();
    const products: PublicProductDTO[] = [];

    for (const p of productsRaw) {
      if (p.units.length === 0) continue;
      categorySet.add(p.category);
      const sb = p.stockBalances[0];
      const availableDec = computeAvailableOnlineQty(
        sb ? sb.qtyOnHand.toString() : "0",
        sb ? sb.reservedQty.toString() : "0",
      );

      const sortedUnits = [...p.units].sort((a, b) =>
        new Decimal(a.factorToBase.toString()).comparedTo(
          new Decimal(b.factorToBase.toString()),
        ),
      );

      const sortedTiers = [...p.priceTiers].sort((a, b) =>
        new Decimal(a.minQty.toString()).comparedTo(
          new Decimal(b.minQty.toString()),
        ),
      );

      products.push({
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        description: p.description,
        imageUrl: p.imageUrl,
        baseUnit: p.baseUnit,
        isWeighable: p.isWeighable,
        availableQtyBase: availableDec.toFixed(3),
        inStock: availableDec.gt(0),
        units: sortedUnits.map((u) => ({
          id: u.id,
          unitName: u.unitName,
          factorToBase: u.factorToBase.toFixed(3),
          sellPrice: u.sellPrice.toFixed(2),
          isBaseUnit: u.isBaseUnit,
          isDefaultSaleUnit: u.isDefaultSaleUnit,
        })),
        priceTiers: sortedTiers.map((t) => ({
          id: t.id,
          productUnitId: t.productUnitId,
          storeId: t.storeId,
          minQty: t.minQty.toFixed(3),
          maxQty: t.maxQty ? t.maxQty.toFixed(3) : null,
          price: t.price.toFixed(2),
          tierLabel: t.tierLabel,
          isActive: t.isActive,
        })),
      });
    }

    const [publicVouchers, ratingAgg] = await Promise.all([
      loyaltyRepository.listPublicActiveVouchers(tenant.id),
      prisma.orderReview.aggregate({
        where: { tenantId: tenant.id },
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);

    const reviewCount = ratingAgg._count._all;
    const averageRating =
      reviewCount > 0 && ratingAgg._avg.rating
        ? Math.round(ratingAgg._avg.rating * 10) / 10
        : 0;

    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        businessType: tenant.businessType as BusinessType,
        tagline: tenant.tagline,
        city: tenant.city,
        address: tenant.address,
        phone: tenant.phone,
        operatingHours: tenant.operatingHours,
      },
      stores: tenant.stores.map(serializeStoreOption),
      activeStore: serializeStoreOption(activeStore),
      categories: Array.from(categorySet).sort((a, b) => a.localeCompare(b)),
      products,
      publicVouchers,
      loyaltyConfig: {
        loyaltyEnabled: tenant.loyaltyEnabled,
        loyaltyEarnRateAmount: tenant.loyaltyEarnRateAmount.toFixed(2),
        loyaltyPointValue: tenant.loyaltyPointValue.toFixed(2),
      },
      ratingSummary: {
        averageRating,
        reviewCount,
      },
    };
  },

  async createPublicOrder(input: {
    tenantSlug: string;
    storeId: string;
    consumerAccountId?: string | null;
    fulfillmentType: FulfillmentType;
    paymentMethod: PaymentMethod;
    paymentChannel?: DigitalPaymentChannel | null;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string | null;
    deliveryLatitude?: number | null;
    deliveryLongitude?: number | null;
    deliveryNotes: string | null;
    deliverySlotLabel?: string | null;
    voucherCode?: string | null;
    redeemPoints?: number;
    items: Array<{
      productId: string;
      productUnitId: string;
      qty: string;
    }>;
    ipAddress?: string | null;
  }): Promise<OnlineOrderDTO> {
    const slug = input.tenantSlug.trim().toLowerCase();
    const normalizedPhone = normalizeWhatsappNumber(input.customerPhone);
    if (!normalizedPhone) {
      throw new AppError(
        "Format nomor WhatsApp tidak valid (gunakan nomor seluler aktif, misal 0812...).",
        400,
      );
    }

    // Gabungkan item duplikat (productId + productUnitId) agar batas tier grosir & stok akurat
    const mergedItemsMap = new Map<
      string,
      { productId: string; productUnitId: string; qtyDec: Decimal }
    >();
    for (const rawItem of input.items) {
      const key = `${rawItem.productId}::${rawItem.productUnitId}`;
      const curQty = new Decimal(rawItem.qty);
      const prev = mergedItemsMap.get(key);
      if (prev) {
        prev.qtyDec = prev.qtyDec.plus(curQty);
      } else {
        mergedItemsMap.set(key, {
          productId: rawItem.productId,
          productUnitId: rawItem.productUnitId,
          qtyDec: curQty,
        });
      }
    }
    const mergedItems = Array.from(mergedItemsMap.values());
    const productIds = Array.from(new Set(mergedItems.map((i) => i.productId)));

    const created = await runWithTransactionRetry(async () => {
      return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const tenant = await tx.tenant.findFirst({
          where: { slug, isActive: true },
        });
        if (!tenant) {
          throw new NotFoundError("Toko tidak ditemukan atau sedang nonaktif.");
        }

        const store = await tx.store.findFirst({
          where: {
            id: input.storeId,
            tenantId: tenant.id,
            isActive: true,
            isOnlineEnabled: true,
          },
        });
        if (!store) {
          throw new NotFoundError(
            "Cabang toko online tidak ditemukan atau sedang tutup.",
          );
        }

        if (input.fulfillmentType === "DELIVERY" && !store.onlineDeliveryEnabled) {
          throw new AppError(
            "Layanan Antar Kurir sedang tidak tersedia di cabang ini.",
            400,
          );
        }
        if (input.fulfillmentType === "PICKUP" && !store.onlinePickupEnabled) {
          throw new AppError(
            "Layanan Ambil di Toko sedang tidak tersedia di cabang ini.",
            400,
          );
        }

        const products = await tx.product.findMany({
          where: {
            tenantId: tenant.id,
            id: { in: productIds },
            isActive: true,
            isOnlineVisible: true,
          },
          include: {
            units: { where: { isActive: true } },
            priceTiers: {
              where: {
                isActive: true,
                OR: [{ storeId: null }, { storeId: store.id }],
              },
            },
            stockBalances: { where: { storeId: store.id } },
          },
        });

        const productMap = new Map(products.map((p) => [p.id, p]));
        const requestedBaseByProduct = new Map<string, Decimal>();

        let subtotalDec = new Decimal(0);
        let savingsDec = new Decimal(0);

        const preparedItems: Array<{
          productId: string;
          productUnitId: string;
          productNameSnapshot: string;
          skuSnapshot: string;
          unitNameSnapshot: string;
          factorToBaseSnapshot: string;
          qty: string;
          qtyBase: string;
          regularUnitPriceSnapshot: string;
          unitPriceSnapshot: string;
          costPriceSnapshot: string;
          appliedTierLabel: string | null;
          lineTotal: string;
        }> = [];

        for (const item of mergedItems) {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new AppError(
              "Salah satu produk di keranjang tidak lagi tersedia di etalase.",
              400,
            );
          }

          const unit = product.units.find((u) => u.id === item.productUnitId);
          if (!unit) {
            throw new AppError(
              `Satuan untuk produk "${product.name}" tidak valid.`,
              400,
            );
          }

          const qtyDec = item.qtyDec;
          if (!product.isWeighable && !qtyDec.isInteger()) {
            throw new AppError(
              `Jumlah "${product.name}" harus bilangan bulat.`,
              400,
            );
          }

          const qtyBaseDec = convertToBaseQty(
            qtyDec.toString(),
            unit.factorToBase.toString(),
          );
          if (qtyBaseDec.lte(0)) {
            throw new AppError(
              `Jumlah "${product.name}" terlalu kecil untuk dihitung stok.`,
              400,
            );
          }
          const prevReq =
            requestedBaseByProduct.get(product.id) ?? new Decimal(0);
          requestedBaseByProduct.set(product.id, prevReq.plus(qtyBaseDec));

          const tierDTOs = product.priceTiers.map((t) => ({
            id: t.id,
            storeId: t.storeId,
            productId: t.productId,
            productUnitId: t.productUnitId,
            minQty: t.minQty.toFixed(3),
            maxQty: t.maxQty ? t.maxQty.toFixed(3) : null,
            price: t.price.toFixed(2),
            tierLabel: t.tierLabel,
            isActive: t.isActive,
          }));

          const resolved = resolveEffectiveUnitPrice({
            unit: { id: unit.id, sellPrice: unit.sellPrice.toFixed(2) },
            qty: qtyDec.toString(),
            priceTiers: tierDTOs,
            storeId: store.id,
          });

          const regularPrice = new Decimal(unit.sellPrice.toString());
          const lineTotal = resolved.unitPrice
            .mul(qtyDec)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          const regularLine = regularPrice
            .mul(qtyDec)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          const lineSavings = Decimal.max(
            new Decimal(0),
            regularLine.minus(lineTotal),
          );
          const costSnapshot = new Decimal(product.costPrice.toString())
            .mul(new Decimal(unit.factorToBase.toString()))
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

          subtotalDec = subtotalDec.plus(lineTotal);
          savingsDec = savingsDec.plus(lineSavings);

          preparedItems.push({
            productId: product.id,
            productUnitId: unit.id,
            productNameSnapshot: product.name,
            skuSnapshot: product.sku,
            unitNameSnapshot: unit.unitName,
            factorToBaseSnapshot: unit.factorToBase.toFixed(3),
            qty: qtyDec.toFixed(3),
            qtyBase: qtyBaseDec.toFixed(3),
            regularUnitPriceSnapshot: regularPrice.toFixed(2),
            unitPriceSnapshot: resolved.unitPrice.toFixed(2),
            costPriceSnapshot: costSnapshot.toFixed(2),
            appliedTierLabel: resolved.appliedTierLabel,
            lineTotal: lineTotal.toFixed(2),
          });
        }

        // Validasi stok tersedia online (qtyOnHand - reservedQty) untuk semua item di dalam transaksi
        for (const [productId, reqBase] of requestedBaseByProduct.entries()) {
          const product = productMap.get(productId)!;
          const sb = product.stockBalances[0];
          const available = computeAvailableOnlineQty(
            sb ? sb.qtyOnHand.toString() : "0",
            sb ? sb.reservedQty.toString() : "0",
          );
          if (available.lt(reqBase)) {
            throw new AppError(
              `Stok "${product.name}" tidak mencukupi (tersedia ${formatStockQtyDisplay(available, product.isWeighable)} ${product.baseUnit}).`,
              400,
            );
          }
        }

        // Validasi minimal belanja untuk pengiriman kurir toko
        const minOrderDec = new Decimal(store.minOrderAmount.toString());
        if (input.fulfillmentType === "DELIVERY" && subtotalDec.lt(minOrderDec)) {
          throw new AppError(
            `Minimal belanja untuk Antar Kurir adalah Rp ${Number(minOrderDec.toFixed(0)).toLocaleString("id-ID")}.`,
            400,
          );
        }

        const storeLat = parseCoordinateValue(store.latitude?.toString());
        const storeLng = parseCoordinateValue(store.longitude?.toString());
        const buyerLat =
          input.fulfillmentType === "DELIVERY"
            ? parseCoordinateValue(input.deliveryLatitude)
            : null;
        const buyerLng =
          input.fulfillmentType === "DELIVERY"
            ? parseCoordinateValue(input.deliveryLongitude)
            : null;

        const computedDistanceKm =
          input.fulfillmentType === "DELIVERY" &&
          isValidGeoPoint(storeLat, storeLng) &&
          isValidGeoPoint(buyerLat, buyerLng)
            ? calculateHaversineDistanceKm(
                storeLat as number,
                storeLng as number,
                buyerLat as number,
                buyerLng as number,
              )
            : null;

        const deliveryResult = computeDistanceDeliveryFee({
          fulfillmentType: input.fulfillmentType,
          subtotal: subtotalDec.toFixed(2),
          baseDeliveryFee: store.deliveryFee.toFixed(2),
          deliveryFeePerKm: store.deliveryFeePerKm.toFixed(2),
          maxDeliveryRadiusKm: store.maxDeliveryRadiusKm?.toFixed(2) ?? null,
          freeDeliveryMinAmount:
            store.freeDeliveryMinAmount?.toFixed(2) ?? null,
          distanceKm: computedDistanceKm,
        });

        if (deliveryResult.outOfRange) {
          throw new AppError(
            `Lokasi pengiriman (${deliveryResult.distanceKm} km) berada di luar jangkauan antar cabang ini (maks. ${deliveryResult.maxDeliveryRadiusKm} km).`,
            400,
          );
        }

        const deliveryCalc = {
          deliveryFee: deliveryResult.fee,
          isFreeDelivery: deliveryResult.isFreeDelivery,
        };

        const now = nowUtc();
        let appliedVoucherId: string | null = null;
        let appliedVoucherCode: string | null = null;
        let voucherDiscountDec = new Decimal(0);

        const cleanVoucherCode = input.voucherCode?.trim().toUpperCase();
        if (cleanVoucherCode) {
          const voucher = await tx.promoVoucher.findUnique({
            where: {
              tenantId_code: {
                tenantId: tenant.id,
                code: cleanVoucherCode,
              },
            },
          });
          if (!voucher) {
            throw new AppError(
              `Kode voucher "${cleanVoucherCode}" tidak ditemukan.`,
              400,
            );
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
            subtotal: subtotalDec,
            deliveryFee: deliveryCalc.deliveryFee,
            fulfillmentType: input.fulfillmentType,
            now,
          });

          if (!evalRes.valid) {
            throw new AppError(
              evalRes.reason ?? "Kode voucher tidak dapat digunakan.",
              400,
            );
          }

          // Naikkan usedCount secara atomik dengan penjagaan kuota
          const quotaGuard =
            voucher.usageLimit !== null
              ? await tx.promoVoucher.updateMany({
                  where: {
                    id: voucher.id,
                    isActive: true,
                    usedCount: { lt: voucher.usageLimit },
                  },
                  data: { usedCount: { increment: 1 } },
                })
              : await tx.promoVoucher.updateMany({
                  where: { id: voucher.id, isActive: true },
                  data: { usedCount: { increment: 1 } },
                });

          if (quotaGuard.count === 0) {
            throw new ConflictError(
              `Kuota voucher "${voucher.code}" baru saja habis.`,
            );
          }

          appliedVoucherId = voucher.id;
          appliedVoucherCode = voucher.code;
          voucherDiscountDec = evalRes.discountAmount;
        }

        // Tukar poin member (hanya jika pembeli login akun konsumen & fitur poin aktif)
        let linkedCustomerId: string | null = null;
        let loyaltyPointsRedeemed = 0;
        let loyaltyDiscountDec = new Decimal(0);
        const requestedPoints = Math.max(0, Math.floor(input.redeemPoints ?? 0));

        if (
          requestedPoints > 0 &&
          input.consumerAccountId &&
          tenant.loyaltyEnabled
        ) {
          const consumerAcc = await tx.consumerAccount.findUnique({
            where: { id: input.consumerAccountId },
            select: { phone: true },
          });
          if (consumerAcc) {
            const variants = buildIndonesianPhoneVariants(consumerAcc.phone);
            const customer = await tx.customer.findFirst({
              where: {
                tenantId: tenant.id,
                phoneWhatsapp: { in: variants },
              },
              select: { id: true, loyaltyPoints: true },
            });

            if (customer && customer.loyaltyPoints > 0) {
              const afterVoucher = Decimal.max(
                new Decimal(0),
                subtotalDec
                  .plus(deliveryCalc.deliveryFee)
                  .minus(voucherDiscountDec),
              );
              const redemption = calculateLoyaltyRedemption({
                loyaltyEnabled: tenant.loyaltyEnabled,
                requestedPoints,
                availablePoints: customer.loyaltyPoints,
                pointValueRupiah: tenant.loyaltyPointValue.toString(),
                maxRedeemableAmount: afterVoucher,
              });

              if (redemption.pointsUsed > 0) {
                linkedCustomerId = customer.id;
                loyaltyPointsRedeemed = redemption.pointsUsed;
                loyaltyDiscountDec = redemption.discountAmount;
              }
            }
          }
        }

        const grandTotalDec = Decimal.max(
          new Decimal(0),
          subtotalDec
            .plus(deliveryCalc.deliveryFee)
            .minus(voucherDiscountDec)
            .minus(loyaltyDiscountDec),
        ).toDecimalPlaces(2);

        const dateSegment = getJakartaDateSegment(now).slice(2); // YYMMDD
        const orderNumber = `ORD-${store.code}-${dateSegment}-${generateRandomOrderTag(4)}`;
        const publicToken = generatePublicToken();

        const resolvedChannel = resolveDigitalPaymentChannel(
          input.paymentMethod,
          input.paymentChannel,
        );

        const order = await tx.onlineOrder.create({
          data: {
            tenantId: tenant.id,
            storeId: store.id,
            customerId: linkedCustomerId,
            consumerAccountId: input.consumerAccountId ?? null,
            orderNumber,
            publicToken,
            status: "NEW",
            fulfillmentType: input.fulfillmentType,
            paymentMethod: input.paymentMethod,
            paymentChannel: resolvedChannel,
            paymentStatus: "UNPAID",
            customerName: input.customerName.trim(),
            customerPhone: normalizedPhone,
            deliveryAddress:
              input.fulfillmentType === "DELIVERY"
                ? input.deliveryAddress?.trim() || null
                : null,
            deliveryLatitude:
              input.fulfillmentType === "DELIVERY" && buyerLat !== null
                ? new Decimal(buyerLat).toFixed(7)
                : null,
            deliveryLongitude:
              input.fulfillmentType === "DELIVERY" && buyerLng !== null
                ? new Decimal(buyerLng).toFixed(7)
                : null,
            deliveryDistanceKm:
              input.fulfillmentType === "DELIVERY" &&
              computedDistanceKm !== null
                ? new Decimal(computedDistanceKm).toFixed(2)
                : null,
            deliveryNotes: input.deliveryNotes?.trim() || null,
            deliverySlotLabel: input.deliverySlotLabel?.trim() || null,
            subtotal: subtotalDec.toFixed(2),
            wholesaleSavings: savingsDec.toFixed(2),
            promoVoucherId: appliedVoucherId,
            voucherCode: appliedVoucherCode,
            voucherDiscount: voucherDiscountDec.toFixed(2),
            loyaltyPointsRedeemed,
            loyaltyDiscount: loyaltyDiscountDec.toFixed(2),
            deliveryFee: deliveryCalc.deliveryFee.toFixed(2),
            grandTotal: grandTotalDec.toFixed(2),
            stockReserved: false,
            items: {
              create: preparedItems.map((it) => ({
                tenantId: tenant.id,
                storeId: store.id,
                productId: it.productId,
                productUnitId: it.productUnitId,
                productNameSnapshot: it.productNameSnapshot,
                skuSnapshot: it.skuSnapshot,
                unitNameSnapshot: it.unitNameSnapshot,
                factorToBaseSnapshot: it.factorToBaseSnapshot,
                qty: it.qty,
                qtyBase: it.qtyBase,
                regularUnitPriceSnapshot: it.regularUnitPriceSnapshot,
                unitPriceSnapshot: it.unitPriceSnapshot,
                costPriceSnapshot: it.costPriceSnapshot,
                appliedTierLabel: it.appliedTierLabel,
                lineTotal: it.lineTotal,
              })),
            },
          },
          include: ORDER_INCLUDE,
        });

        if (linkedCustomerId && loyaltyPointsRedeemed > 0) {
          await loyaltyRepository.recordLoyaltyPointDeltaInTx(tx, {
            tenantId: tenant.id,
            customerId: linkedCustomerId,
            entryType: "REDEEM",
            pointsDelta: -loyaltyPointsRedeemed,
            referenceType: "ONLINE_ORDER",
            referenceId: order.id,
            notes: `Tukar poin pada pesanan ${order.orderNumber}`,
          });
        }

        await tx.auditLog.create({
          data: {
            tenantId: tenant.id,
            storeId: store.id,
            action: "ONLINE_ORDER_CREATED",
            entityType: "ONLINE_ORDER",
            entityId: order.id,
            metadata: JSON.stringify({
              orderNumber: order.orderNumber,
              fulfillmentType: order.fulfillmentType,
              paymentMethod: order.paymentMethod,
              itemCount: preparedItems.length,
              grandTotal: order.grandTotal.toFixed(2),
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return order;
      });
    });

    // Terbitkan tagihan digital (QRIS Dinamis / Virtual Account) untuk metode non-tunai
    const chargeChannel = created.paymentChannel as DigitalPaymentChannel | null;
    if (
      chargeChannel &&
      new Decimal(created.grandTotal.toString()).gt(0)
    ) {
      const charge = await createDigitalPaymentCharge({
        externalOrderId: created.orderNumber,
        grossAmount: created.grandTotal.toFixed(2),
        channel: chargeChannel,
        customerName: created.customerName,
        customerPhone: created.customerPhone,
        storeName: created.tenant.name,
      });

      const refreshed = await prisma.$transaction(async (tx) => {
        await tx.paymentTransaction.create({
          data: {
            tenantId: created.tenantId,
            storeId: created.storeId,
            onlineOrderId: created.id,
            provider: charge.provider,
            channel: charge.channel,
            externalOrderId: charge.externalOrderId,
            providerTransactionId: charge.providerTransactionId,
            grossAmount: charge.grossAmount,
            status: "PENDING",
            qrString: charge.qrString,
            vaNumber: charge.vaNumber,
            bankCode: charge.bankCode,
            paymentUrl: charge.paymentUrl,
            expiresAt: charge.expiresAt,
            rawResponse: charge.rawResponse,
          },
        });

        return tx.onlineOrder.update({
          where: { id: created.id },
          data: { paymentExpiresAt: charge.expiresAt },
          include: ORDER_INCLUDE,
        });
      });

      return serializeOnlineOrder(refreshed, { includePublicToken: true });
    }

    return serializeOnlineOrder(created, { includePublicToken: true });
  },

  async findPublicOrderByNumber(
    orderNumber: string,
    token?: string | null,
    options?: { viewerConsumerId?: string | null },
  ): Promise<OnlineOrderDTO | null> {
    paymentRepository.triggerLazyExpirySweep();

    const order = await prisma.onlineOrder.findUnique({
      where: { orderNumber: orderNumber.trim().toUpperCase() },
      include: ORDER_INCLUDE,
    });
    if (!order) return null;

    const hasValidToken = tokensEqual(token, order.publicToken);
    const isOwnerConsumer = Boolean(
      options?.viewerConsumerId &&
        order.consumerAccountId === options.viewerConsumerId,
    );
    return serializeOnlineOrder(order, {
      includePublicToken: false,
      maskSensitive: !(hasValidToken || isOwnerConsumer),
      canConsumerCancel: isOwnerConsumer && order.status === "NEW",
    });
  },

  async listOrders(params: {
    tenantId: string;
    storeId: string;
    status?: OnlineOrderStatus | "ALL";
    search?: string;
    limit?: number;
  }): Promise<{ orders: OnlineOrderDTO[]; stats: OnlineOrderListStatsDTO }> {
    paymentRepository.triggerLazyExpirySweep();
    const keyword = params.search?.trim();

    const [ordersRaw, grouped] = await Promise.all([
      prisma.onlineOrder.findMany({
        where: {
          tenantId: params.tenantId,
          storeId: params.storeId,
          ...(params.status && params.status !== "ALL"
            ? { status: params.status }
            : {}),
          ...(keyword
            ? {
                OR: [
                  { orderNumber: { contains: keyword } },
                  { customerName: { contains: keyword } },
                  { customerPhone: { contains: keyword } },
                ],
              }
            : {}),
        },
        include: ORDER_INCLUDE,
        orderBy: [{ createdAt: "desc" }],
        take: params.limit ?? 60,
      }),
      prisma.onlineOrder.groupBy({
        by: ["status"],
        where: {
          tenantId: params.tenantId,
          storeId: params.storeId,
        },
        _count: { _all: true },
      }),
    ]);

    const countMap = new Map<string, number>();
    for (const g of grouped) {
      countMap.set(g.status, g._count._all);
    }

    const stats: OnlineOrderListStatsDTO = {
      newCount: countMap.get("NEW") ?? 0,
      inProgressCount:
        (countMap.get("CONFIRMED") ?? 0) + (countMap.get("PREPARING") ?? 0),
      readyOrDeliveryCount:
        (countMap.get("OUT_FOR_DELIVERY") ?? 0) +
        (countMap.get("READY_FOR_PICKUP") ?? 0),
      completedCount: countMap.get("COMPLETED") ?? 0,
      cancelledCount: countMap.get("CANCELLED") ?? 0,
    };

    return {
      orders: ordersRaw.map((o) =>
        serializeOnlineOrder(o, {
          includePublicToken: true,
          maskSensitive: false,
        }),
      ),
      stats,
    };
  },

  async countNewOrders(tenantId: string, storeId: string): Promise<number> {
    return prisma.onlineOrder.count({
      where: { tenantId, storeId, status: "NEW" },
    });
  },

  async transitionOrderStatusAtomic(input: {
    tenantId: string;
    storeId: string;
    orderId: string;
    actorUserId: string;
    deviceId: string | null;
    nextStatus:
      | "CONFIRMED"
      | "PREPARING"
      | "OUT_FOR_DELIVERY"
      | "READY_FOR_PICKUP";
    paymentStatus?: OnlinePaymentStatus;
    paymentReference?: string | null;
    ipAddress?: string | null;
  }): Promise<OnlineOrderDTO> {
    const updated = await runWithTransactionRetry(async () => {
      return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const order = await tx.onlineOrder.findFirst({
          where: {
            id: input.orderId,
            tenantId: input.tenantId,
            storeId: input.storeId,
          },
          include: ORDER_INCLUDE,
        });

        if (!order) {
          throw new NotFoundError("Pesanan online tidak ditemukan.");
        }

        const currentStatus = order.status as OnlineOrderStatus;
        const fulfillmentType = order.fulfillmentType as FulfillmentType;

        if (
          !isValidOrderStatusTransition({
            currentStatus,
            nextStatus: input.nextStatus,
            fulfillmentType,
          })
        ) {
          throw new AppError(
            `Status pesanan tidak dapat diubah dari ${currentStatus} ke ${input.nextStatus}.`,
            400,
          );
        }

        const now = nowUtc();
        let nextStockReserved = order.stockReserved;

        // Tahan stok secara atomik pada StockBalance.reservedQty saat CONFIRMED
        if (input.nextStatus === "CONFIRMED" && !order.stockReserved) {
          const qtyByProduct = new Map<string, Decimal>();
          for (const item of order.items) {
            const prev = qtyByProduct.get(item.productId) ?? new Decimal(0);
            qtyByProduct.set(
              item.productId,
              prev.plus(new Decimal(item.qtyBase.toString())),
            );
          }

          for (const [productId, reqBase] of qtyByProduct.entries()) {
            const sb = await tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: input.storeId,
                  productId,
                },
              },
            });

            if (!sb) {
              throw new ConflictError(
                "Saldo stok produk tidak ditemukan pada cabang ini.",
              );
            }

            const available = computeAvailableOnlineQty(
              sb.qtyOnHand.toString(),
              sb.reservedQty.toString(),
            );
            if (available.lt(reqBase)) {
              const itemName =
                order.items.find((i) => i.productId === productId)
                  ?.productNameSnapshot ?? "Produk";
              throw new ConflictError(
                `Stok tersedia untuk "${itemName}" tidak cukup untuk dikonfirmasi (tersedia ${formatStockQtyDisplay(available, true)}).`,
              );
            }

            const nextReserved = new Decimal(sb.reservedQty.toString())
              .plus(reqBase)
              .toDecimalPlaces(3);

            const res = await tx.stockBalance.updateMany({
              where: { id: sb.id, version: sb.version },
              data: {
                reservedQty: nextReserved.toFixed(3),
                version: { increment: 1 },
              },
            });
            if (res.count === 0) {
              throw new OptimisticLockError(
                "Stok berubah bersamaan saat menahan stok pesanan online.",
              );
            }

            const freshSb = await tx.stockBalance.findUnique({
              where: { id: sb.id },
            });
            if (freshSb) {
              await tx.syncChange.create({
                data: {
                  tenantId: input.tenantId,
                  storeId: input.storeId,
                  entityType: "STOCK_BALANCE",
                  entityId: freshSb.id,
                  changeType: "UPSERT",
                  payload: JSON.stringify(freshSb),
                  changedAt: now,
                },
              });
            }
          }

          nextStockReserved = true;
        }

        const guardRes = await tx.onlineOrder.updateMany({
          where: {
            id: order.id,
            status: order.status,
            stockReserved: order.stockReserved,
          },
          data: {
            status: input.nextStatus,
            stockReserved: nextStockReserved,
            handledByUserId: input.actorUserId,
            ...(input.paymentStatus
              ? { paymentStatus: input.paymentStatus }
              : {}),
            ...(input.paymentReference !== undefined
              ? { paymentReference: input.paymentReference?.trim() || null }
              : {}),
            ...(input.nextStatus === "CONFIRMED" ? { confirmedAt: now } : {}),
            ...(input.nextStatus === "PREPARING" ? { preparedAt: now } : {}),
            ...(input.nextStatus === "OUT_FOR_DELIVERY" ||
            input.nextStatus === "READY_FOR_PICKUP"
              ? { dispatchedAt: now }
              : {}),
          },
        });
        if (guardRes.count === 0) {
          throw new OptimisticLockError(
            "Status pesanan berubah bersamaan. Silakan muat ulang dan coba lagi.",
          );
        }
        const updatedOrder = await tx.onlineOrder.findUniqueOrThrow({
          where: { id: order.id },
          include: ORDER_INCLUDE,
        });

        await tx.auditLog.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            actorUserId: input.actorUserId,
            deviceId: input.deviceId,
            action: `ONLINE_ORDER_${input.nextStatus}`,
            entityType: "ONLINE_ORDER",
            entityId: updatedOrder.id,
            metadata: JSON.stringify({
              orderNumber: updatedOrder.orderNumber,
              fromStatus: currentStatus,
              toStatus: input.nextStatus,
              stockReserved: updatedOrder.stockReserved,
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return updatedOrder;
      });
    });

    return serializeOnlineOrder(updated, {
      includePublicToken: true,
      maskSensitive: false,
    });
  },

  async cancelOrderAtomic(input: {
    tenantId: string;
    storeId: string;
    orderId: string;
    actorUserId: string;
    deviceId: string | null;
    reason: string;
    ipAddress?: string | null;
  }): Promise<OnlineOrderDTO> {
    const cancelled = await runWithTransactionRetry(async () => {
      return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const order = await tx.onlineOrder.findFirst({
          where: {
            id: input.orderId,
            tenantId: input.tenantId,
            storeId: input.storeId,
          },
          include: ORDER_INCLUDE,
        });

        if (!order) {
          throw new NotFoundError("Pesanan online tidak ditemukan.");
        }

        if (order.status === "COMPLETED" || order.status === "CANCELLED") {
          throw new AppError(
            `Pesanan dengan status ${order.status} tidak dapat dibatalkan.`,
            400,
          );
        }

        const now = nowUtc();

        // Lepas stok yang ditahan jika sebelumnya sudah CONFIRMED
        if (order.stockReserved) {
          const qtyByProduct = new Map<string, Decimal>();
          for (const item of order.items) {
            const prev = qtyByProduct.get(item.productId) ?? new Decimal(0);
            qtyByProduct.set(
              item.productId,
              prev.plus(new Decimal(item.qtyBase.toString())),
            );
          }

          for (const [productId, relBase] of qtyByProduct.entries()) {
            const sb = await tx.stockBalance.findUnique({
              where: {
                storeId_productId: {
                  storeId: input.storeId,
                  productId,
                },
              },
            });
            if (!sb) continue;

            const nextReserved = Decimal.max(
              new Decimal(0),
              new Decimal(sb.reservedQty.toString()).minus(relBase),
            ).toDecimalPlaces(3);

            const res = await tx.stockBalance.updateMany({
              where: { id: sb.id, version: sb.version },
              data: {
                reservedQty: nextReserved.toFixed(3),
                version: { increment: 1 },
              },
            });
            if (res.count === 0) {
              throw new OptimisticLockError(
                "Stok berubah bersamaan saat melepas reservasi pesanan online.",
              );
            }

            const freshSb = await tx.stockBalance.findUnique({
              where: { id: sb.id },
            });
            if (freshSb) {
              await tx.syncChange.create({
                data: {
                  tenantId: input.tenantId,
                  storeId: input.storeId,
                  entityType: "STOCK_BALANCE",
                  entityId: freshSb.id,
                  changeType: "UPSERT",
                  payload: JSON.stringify(freshSb),
                  changedAt: now,
                },
              });
            }
          }
        }

        const cancelGuard = await tx.onlineOrder.updateMany({
          where: {
            id: order.id,
            status: order.status,
            stockReserved: order.stockReserved,
          },
          data: {
            status: "CANCELLED",
            stockReserved: false,
            cancelReason: input.reason.trim(),
            handledByUserId: input.actorUserId,
            cancelledAt: now,
          },
        });
        if (cancelGuard.count === 0) {
          throw new OptimisticLockError(
            "Status pesanan berubah bersamaan saat pembatalan.",
          );
        }

        if (order.promoVoucherId) {
          await tx.promoVoucher.updateMany({
            where: { id: order.promoVoucherId, usedCount: { gt: 0 } },
            data: { usedCount: { decrement: 1 } },
          });
        }

        if (order.customerId && order.loyaltyPointsRedeemed > 0) {
          await loyaltyRepository.recordLoyaltyPointDeltaInTx(tx, {
            tenantId: input.tenantId,
            customerId: order.customerId,
            entryType: "REVERSAL",
            pointsDelta: order.loyaltyPointsRedeemed,
            referenceType: "ONLINE_ORDER",
            referenceId: order.id,
            notes: `Pengembalian poin karena pembatalan pesanan ${order.orderNumber}`,
          });
        }

        const updatedOrder = await tx.onlineOrder.findUniqueOrThrow({
          where: { id: order.id },
          include: ORDER_INCLUDE,
        });

        await tx.auditLog.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            actorUserId: input.actorUserId,
            deviceId: input.deviceId,
            action: "ONLINE_ORDER_CANCELLED",
            entityType: "ONLINE_ORDER",
            entityId: updatedOrder.id,
            metadata: JSON.stringify({
              orderNumber: updatedOrder.orderNumber,
              previousStatus: order.status,
              releasedStock: order.stockReserved,
              reason: input.reason.trim(),
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return updatedOrder;
      });
    });

    return serializeOnlineOrder(cancelled, {
      includePublicToken: true,
      maskSensitive: false,
    });
  },

  async cancelOrderByConsumerAtomic(input: {
    consumerId: string;
    orderId: string;
    reason: string;
    ipAddress?: string | null;
  }): Promise<OnlineOrderDTO> {
    const cancelled = await runWithTransactionRetry(async () => {
      return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const order = await tx.onlineOrder.findFirst({
          where: {
            id: input.orderId,
            consumerAccountId: input.consumerId,
          },
          include: ORDER_INCLUDE,
        });

        if (!order) {
          throw new NotFoundError("Pesanan tidak ditemukan.");
        }

        if (order.status !== "NEW") {
          throw new AppError(
            "Pesanan hanya dapat dibatalkan sendiri sebelum dikonfirmasi toko. Hubungi toko via WhatsApp untuk bantuan.",
            400,
          );
        }

        const now = nowUtc();
        const cancelGuard = await tx.onlineOrder.updateMany({
          where: {
            id: order.id,
            consumerAccountId: input.consumerId,
            status: "NEW",
            stockReserved: false,
          },
          data: {
            status: "CANCELLED",
            cancelReason: input.reason.trim() || "Dibatalkan oleh pembeli",
            cancelledAt: now,
          },
        });
        if (cancelGuard.count === 0) {
          throw new OptimisticLockError(
            "Status pesanan baru saja diperbarui oleh toko. Muat ulang status pesanan Anda.",
          );
        }

        if (order.promoVoucherId) {
          await tx.promoVoucher.updateMany({
            where: { id: order.promoVoucherId, usedCount: { gt: 0 } },
            data: { usedCount: { decrement: 1 } },
          });
        }

        if (order.customerId && order.loyaltyPointsRedeemed > 0) {
          await loyaltyRepository.recordLoyaltyPointDeltaInTx(tx, {
            tenantId: order.tenantId,
            customerId: order.customerId,
            entryType: "REVERSAL",
            pointsDelta: order.loyaltyPointsRedeemed,
            referenceType: "ONLINE_ORDER",
            referenceId: order.id,
            notes: `Pengembalian poin karena pembatalan pesanan ${order.orderNumber}`,
          });
        }

        const updatedOrder = await tx.onlineOrder.findUniqueOrThrow({
          where: { id: order.id },
          include: ORDER_INCLUDE,
        });

        await tx.auditLog.create({
          data: {
            tenantId: order.tenantId,
            storeId: order.storeId,
            action: "ONLINE_ORDER_CANCELLED_BY_CONSUMER",
            entityType: "ONLINE_ORDER",
            entityId: updatedOrder.id,
            metadata: JSON.stringify({
              orderNumber: updatedOrder.orderNumber,
              consumerAccountId: input.consumerId,
              reason: input.reason.trim() || "Dibatalkan oleh pembeli",
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return updatedOrder;
      });
    });

    return serializeOnlineOrder(cancelled, {
      includePublicToken: true,
      maskSensitive: false,
    });
  },

  async completeOrderAtomic(input: {
    tenantId: string;
    storeId: string;
    orderId: string;
    actorUserId: string;
    deviceId: string | null;
    paymentMethod?: PaymentMethod;
    paymentReference?: string | null;
    notes?: string | null;
    ipAddress?: string | null;
  }): Promise<OnlineOrderDTO> {
    const completed = await runWithTransactionRetry(async () => {
      return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const order = await tx.onlineOrder.findFirst({
          where: {
            id: input.orderId,
            tenantId: input.tenantId,
            storeId: input.storeId,
          },
          include: ORDER_INCLUDE,
        });

        if (!order) {
          throw new NotFoundError("Pesanan online tidak ditemukan.");
        }

        if (order.status === "COMPLETED" || order.sale) {
          throw new ConflictError("Pesanan ini sudah diselesaikan sebelumnya.");
        }

        const currentStatus = order.status as OnlineOrderStatus;
        const fulfillmentType = order.fulfillmentType as FulfillmentType;
        if (
          !isValidOrderStatusTransition({
            currentStatus,
            nextStatus: "COMPLETED",
            fulfillmentType,
          })
        ) {
          throw new AppError(
            "Pesanan hanya dapat diselesaikan setelah berstatus Sedang Diantar Kurir atau Siap Diambil.",
            400,
          );
        }

        const tenant = await tx.tenant.findUnique({
          where: { id: input.tenantId },
          select: { stockPolicy: true },
        });
        const strictStock = tenant?.stockPolicy === "STRICT_STOCK";

        // 1. Tentukan terminal kasir: pakai perangkat aktif atau fallback ke terminal virtual ONLINE-WEB
        let resolvedDevice = input.deviceId
          ? await tx.device.findFirst({
              where: {
                id: input.deviceId,
                tenantId: input.tenantId,
                storeId: input.storeId,
                isActive: true,
              },
            })
          : null;

        if (!resolvedDevice) {
          resolvedDevice = await tx.device.findUnique({
            where: {
              tenantId_storeId_deviceCode: {
                tenantId: input.tenantId,
                storeId: input.storeId,
                deviceCode: "ONLINE-WEB",
              },
            },
          });

          if (!resolvedDevice) {
            resolvedDevice = await tx.device.create({
              data: {
                tenantId: input.tenantId,
                storeId: input.storeId,
                deviceCode: "ONLINE-WEB",
                deviceName: "Portal Pesanan Online",
                isActive: true,
              },
            });
          }
        }

        // 2. Kaitkan ke shift kasir terbuka pada terminal tersebut dengan row lock
        const openShiftId = await shiftRepository.findOpenShiftIdInTx(tx, {
          tenantId: input.tenantId,
          storeId: input.storeId,
          deviceId: resolvedDevice.id,
        });

        const now = nowUtc();

        // 3. Kaitkan atau buat profil pelanggan dari nomor WhatsApp pemesan
        let customerId = order.customerId;
        if (!customerId) {
          const normalizedCustPhone =
            normalizeWhatsappNumber(order.customerPhone) ??
            order.customerPhone;
          const phoneVariants =
            buildIndonesianPhoneVariants(normalizedCustPhone);

          const existingCust = await tx.customer.findFirst({
            where: {
              tenantId: input.tenantId,
              phoneWhatsapp: { in: phoneVariants },
            },
            select: { id: true },
          });

          if (existingCust) {
            customerId = existingCust.id;
          } else {
            const lastCustRows = await tx.$queryRaw<Array<{ code: string }>>`
              SELECT code
              FROM customers
              WHERE tenantId = ${input.tenantId}
                AND code LIKE 'CUST-%'
                AND code REGEXP '^CUST-[0-9]+$'
              ORDER BY CHAR_LENGTH(code) DESC, code DESC
              LIMIT 1
            `;
            const lastCust = lastCustRows[0] ?? null;
            const parsedLast = lastCust
              ? Number.parseInt(lastCust.code.replace("CUST-", ""), 10) || 0
              : 0;
            const custCount = await tx.customer.count({
              where: { tenantId: input.tenantId },
            });
            const nextCustNum = Math.max(parsedLast, custCount) + 1;
            const custCode = `CUST-${String(nextCustNum).padStart(4, "0")}`;
            const createdCust = await tx.customer.create({
              data: {
                tenantId: input.tenantId,
                code: custCode,
                name: order.customerName,
                phoneWhatsapp: normalizedCustPhone,
                address: order.deliveryAddress,
                isActive: true,
              },
            });
            await tx.syncChange.create({
              data: {
                tenantId: input.tenantId,
                storeId: null,
                entityType: "CUSTOMER",
                entityId: createdCust.id,
                changeType: "UPSERT",
                payload: JSON.stringify(createdCust),
                changedAt: now,
              },
            });
            customerId = createdCust.id;
          }
        }

        // 4. Hitung nomor struk resmi INV-{STORE}-{YYYYMMDD}-{DEVICE}-{0001}
        const dateSegment = getJakartaDateSegment(now);
        const receiptPrefix = `INV-${order.store.code}-${dateSegment}-${resolvedDevice.deviceCode}-`;
        const receiptLikePrefix = `${receiptPrefix.replace(/[!%_]/g, "!$&")}%`;
        const lastSaleRows = await tx.$queryRaw<
          Array<{ receiptNumber: string }>
        >`
          SELECT receiptNumber
          FROM sales
          WHERE tenantId = ${input.tenantId}
            AND receiptNumber LIKE ${receiptLikePrefix} ESCAPE '!'
          ORDER BY CHAR_LENGTH(receiptNumber) DESC, receiptNumber DESC
          LIMIT 1
        `;
        const lastSale = lastSaleRows[0] ?? null;
        const lastSeq = lastSale
          ? Number.parseInt(
              lastSale.receiptNumber.slice(receiptPrefix.length),
              10,
            ) || 0
          : 0;
        const receiptNumber = `${receiptPrefix}${String(lastSeq + 1).padStart(4, "0")}`;

        const finalPaymentMethod =
          input.paymentMethod ?? (order.paymentMethod as PaymentMethod);
        const finalPaymentRef =
          input.paymentReference?.trim() || order.paymentReference || null;

        const deliveryNotePart = new Decimal(order.deliveryFee.toString()).gt(0)
          ? ` | Ongkir: Rp ${Number(order.deliveryFee.toFixed(0)).toLocaleString("id-ID")}`
          : "";
        const saleNotes = [
          `Pesanan Online ${order.orderNumber} (${order.fulfillmentType === "DELIVERY" ? "Antar Kurir" : "Ambil di Toko"})${deliveryNotePart}`,
          input.notes?.trim() || null,
        ]
          .filter(Boolean)
          .join(" · ");

        // 5. Potong stok asli + lepas reservedQty dengan Optimistic Locking
        const qtyByProduct = new Map<string, Decimal>();
        for (const item of order.items) {
          const prev = qtyByProduct.get(item.productId) ?? new Decimal(0);
          qtyByProduct.set(
            item.productId,
            prev.plus(new Decimal(item.qtyBase.toString())),
          );
        }

        let hasStockShortage = false;
        const stockAuditRows: Array<{
          productId: string;
          qtyDeltaBase: string;
          qtyBeforeBase: string;
          qtyAfterBase: string;
          unitCost: string;
          stockBalanceId: string;
        }> = [];

        for (const [productId, totalQtyBase] of qtyByProduct.entries()) {
          const sampleItem = order.items.find((i) => i.productId === productId);
          const factorDec = sampleItem
            ? new Decimal(sampleItem.factorToBaseSnapshot.toString())
            : new Decimal(1);
          const baseUnitCost = sampleItem
            ? (factorDec.gt(0)
                ? new Decimal(sampleItem.costPriceSnapshot.toString()).div(
                    factorDec,
                  )
                : new Decimal(sampleItem.costPriceSnapshot.toString())
              )
                .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
                .toFixed(2)
            : "0.00";
          let sb = await tx.stockBalance.findUnique({
            where: {
              storeId_productId: {
                storeId: input.storeId,
                productId,
              },
            },
          });

          if (!sb) {
            sb = await tx.stockBalance.create({
              data: {
                tenantId: input.tenantId,
                storeId: input.storeId,
                productId,
                qtyOnHand: "0.000",
                reservedQty: "0.000",
                hasShortage: false,
                version: 1,
              },
            });
          }

          const beforeDec = new Decimal(sb.qtyOnHand.toString());
          const afterDec = beforeDec.minus(totalQtyBase).toDecimalPlaces(3);

          if (strictStock && afterDec.isNegative()) {
            const itemName =
              order.items.find((i) => i.productId === productId)
                ?.productNameSnapshot ?? "Produk";
            throw new ConflictError(
              `Stok "${itemName}" tidak mencukupi untuk menyelesaikan pesanan (stok fisik ${formatStockQtyDisplay(beforeDec, true)}).`,
            );
          }

          if (afterDec.isNegative()) {
            hasStockShortage = true;
          }

          const nextReserved = order.stockReserved
            ? Decimal.max(
                new Decimal(0),
                new Decimal(sb.reservedQty.toString()).minus(totalQtyBase),
              ).toDecimalPlaces(3)
            : new Decimal(sb.reservedQty.toString());

          const upd = await tx.stockBalance.updateMany({
            where: { id: sb.id, version: sb.version },
            data: {
              qtyOnHand: afterDec.toFixed(3),
              reservedQty: nextReserved.toFixed(3),
              hasShortage: afterDec.isNegative(),
              version: { increment: 1 },
            },
          });
          if (upd.count === 0) {
            throw new OptimisticLockError(
              "Stok berubah bersamaan saat menyelesaikan pesanan online.",
            );
          }

          stockAuditRows.push({
            productId,
            qtyDeltaBase: totalQtyBase.negated().toFixed(3),
            qtyBeforeBase: beforeDec.toFixed(3),
            qtyAfterBase: afterDec.toFixed(3),
            unitCost: baseUnitCost,
            stockBalanceId: sb.id,
          });
        }

        // 6. Buat record Sale (channel = "ONLINE") + SaleItem + SalePayment
        const orderSubtotalDec = new Decimal(order.subtotal.toString());
        const orderDeliveryDec = new Decimal(order.deliveryFee.toString());
        const orderVoucherDec = new Decimal(order.voucherDiscount.toString());
        const orderGrandDec = new Decimal(order.grandTotal.toString());
        const effectiveDeliveryFee =
          order.promoVoucher?.discountType === "FREE_DELIVERY"
            ? Decimal.max(
                new Decimal(0),
                orderDeliveryDec.minus(orderVoucherDec),
              ).toDecimalPlaces(2)
            : orderDeliveryDec;
        const effectiveMerchandiseDiscount = Decimal.max(
          new Decimal(0),
          orderSubtotalDec.minus(orderGrandDec.minus(effectiveDeliveryFee)),
        ).toDecimalPlaces(2);

        const onlinePointsEarned = calculateEarnedLoyaltyPoints({
          loyaltyEnabled: order.tenant.loyaltyEnabled,
          eligibleAmount: orderGrandDec,
          earnRateAmount: order.tenant.loyaltyEarnRateAmount.toString(),
        });

        const sale = await tx.sale.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            deviceId: resolvedDevice.id,
            shiftId: openShiftId,
            cashierUserId: input.actorUserId,
            customerId,
            receiptNumber,
            channel: "ONLINE",
            onlineOrderId: order.id,
            status: "COMPLETED",
            paymentStatus: "PAID",
            subtotal: orderSubtotalDec.toFixed(2),
            discountTotal: effectiveMerchandiseDiscount.toFixed(2),
            taxTotal: "0.00",
            deliveryFee: effectiveDeliveryFee.toFixed(2),
            grandTotal: orderGrandDec.toFixed(2),
            paidTotal: orderGrandDec.toFixed(2),
            changeTotal: "0.00",
            loyaltyPointsEarned: onlinePointsEarned,
            hasStockShortage,
            notes: saleNotes,
            soldAt: now,
            items: {
              create: order.items.map((item) => ({
                tenantId: input.tenantId,
                storeId: input.storeId,
                productId: item.productId,
                productUnitId: item.productUnitId,
                productNameSnapshot: item.productNameSnapshot,
                skuSnapshot: item.skuSnapshot,
                unitNameSnapshot: item.unitNameSnapshot,
                factorToBaseSnapshot: item.factorToBaseSnapshot.toFixed(3),
                qty: item.qty.toFixed(3),
                qtyBase: item.qtyBase.toFixed(3),
                unitPriceSnapshot: item.unitPriceSnapshot.toFixed(2),
                costPriceSnapshot: item.costPriceSnapshot.toFixed(2),
                discountAmount: "0.00",
                lineTotal: item.lineTotal.toFixed(2),
              })),
            },
            payments: {
              create: {
                tenantId: input.tenantId,
                storeId: input.storeId,
                paymentMethod: finalPaymentMethod,
                amount: order.grandTotal.toFixed(2),
                referenceNo: finalPaymentRef,
                paidAt: now,
              },
            },
          },
        });

        for (const row of stockAuditRows) {
          await tx.stockMovement.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              productId: row.productId,
              movementType: "SALE",
              qtyDeltaBase: row.qtyDeltaBase,
              qtyBeforeBase: row.qtyBeforeBase,
              qtyAfterBase: row.qtyAfterBase,
              unitCost: row.unitCost,
              referenceType: "SALE",
              referenceId: sale.id,
              deviceId: resolvedDevice.id,
              createdByUserId: input.actorUserId,
              notes: `Penjualan Online ${order.orderNumber} (${receiptNumber})`,
              occurredAt: now,
            },
          });

          const freshSb = await tx.stockBalance.findUnique({
            where: { id: row.stockBalanceId },
          });
          if (freshSb) {
            await tx.syncChange.create({
              data: {
                tenantId: input.tenantId,
                storeId: input.storeId,
                entityType: "STOCK_BALANCE",
                entityId: freshSb.id,
                changeType: "UPSERT",
                payload: JSON.stringify(freshSb),
                changedAt: now,
              },
            });
          }
        }

        // 7. Perbarui OnlineOrder ke COMPLETED
        const completeGuard = await tx.onlineOrder.updateMany({
          where: {
            id: order.id,
            status: order.status,
            stockReserved: order.stockReserved,
          },
          data: {
            status: "COMPLETED",
            paymentMethod: finalPaymentMethod,
            paymentStatus: "PAID",
            paymentReference: finalPaymentRef,
            customerId,
            loyaltyPointsEarned: onlinePointsEarned,
            stockReserved: false,
            handledByUserId: input.actorUserId,
            completedAt: now,
          },
        });
        if (completeGuard.count === 0) {
          throw new OptimisticLockError(
            "Status pesanan berubah bersamaan saat penyelesaian transaksi.",
          );
        }

        if (customerId && onlinePointsEarned > 0) {
          await loyaltyRepository.recordLoyaltyPointDeltaInTx(tx, {
            tenantId: input.tenantId,
            customerId,
            entryType: "EARN",
            pointsDelta: onlinePointsEarned,
            referenceType: "ONLINE_ORDER",
            referenceId: order.id,
            notes: `Poin pesanan online ${order.orderNumber}`,
          });
        }

        const updatedOrder = await tx.onlineOrder.findUniqueOrThrow({
          where: { id: order.id },
          include: ORDER_INCLUDE,
        });

        await tx.auditLog.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            actorUserId: input.actorUserId,
            deviceId: resolvedDevice.id,
            action: "ONLINE_ORDER_COMPLETED",
            entityType: "ONLINE_ORDER",
            entityId: updatedOrder.id,
            metadata: JSON.stringify({
              orderNumber: updatedOrder.orderNumber,
              saleId: sale.id,
              receiptNumber: sale.receiptNumber,
              paymentMethod: finalPaymentMethod,
              grandTotal: sale.grandTotal.toFixed(2),
              shiftId: openShiftId,
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return updatedOrder;
      });
    });

    return serializeOnlineOrder(completed, {
      includePublicToken: true,
      maskSensitive: false,
    });
  },
};
