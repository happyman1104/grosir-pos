import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import {
  convertToBaseQty,
  resolveEffectiveUnitPrice,
} from "@/features/inventory/pricing";
import {
  computeAvailableOnlineQty,
  computeOnlineDeliveryFee,
  isValidOrderStatusTransition,
  maskDeliveryAddress,
  maskPhoneNumber,
} from "@/features/o2o/calculations";
import { prisma } from "@/infrastructure/database/prisma";
import {
  formatJakartaDateTime,
  getJakartaDateSegment,
  nowUtc,
} from "@/lib/date";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { OptimisticLockError, runWithTransactionRetry } from "@/lib/retry";
import type {
  BusinessType,
  FulfillmentType,
  OnlineOrderStatus,
  OnlinePaymentStatus,
  PaymentMethod,
} from "@/types/enums";
import type {
  OnlineOrderDTO,
  OnlineOrderListStatsDTO,
  PublicProductDTO,
  PublicStoreOptionDTO,
  PublicStorefrontResponseDTO,
} from "@/types/o2o";

const ORDER_INCLUDE = {
  tenant: {
    select: {
      name: true,
      slug: true,
      phone: true,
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
  items: {
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.OnlineOrderInclude;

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

function generatePublicToken(): string {
  return randomBytes(16).toString("hex");
}

function serializeStoreOption(store: {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  isMain: boolean;
  isOnlineEnabled: boolean;
  onlineDeliveryEnabled: boolean;
  onlinePickupEnabled: boolean;
  deliveryFee: Prisma.Decimal;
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
    isMain: store.isMain,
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
  };
}

function serializeOrder(
  order: OnlineOrderWithRelations,
  options?: { includePublicToken?: boolean; maskSensitive?: boolean },
): OnlineOrderDTO {
  const storeWa =
    order.store.onlineWhatsapp?.trim() ||
    order.store.phone?.trim() ||
    order.tenant.phone?.trim() ||
    null;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    ...(options?.includePublicToken ? { publicToken: order.publicToken } : {}),
    status: order.status as OnlineOrderStatus,
    fulfillmentType: order.fulfillmentType as FulfillmentType,
    paymentMethod: order.paymentMethod as PaymentMethod,
    paymentStatus: order.paymentStatus as OnlinePaymentStatus,
    paymentReference: order.paymentReference,
    storeId: order.storeId,
    storeCode: order.store.code,
    storeName: order.store.name,
    storeAddress: order.store.address,
    storeWhatsapp: storeWa,
    storePaymentNotes: order.store.onlinePaymentNotes,
    tenantName: order.tenant.name,
    tenantSlug: order.tenant.slug,
    customerId: order.customerId,
    customerName: order.customerName,
    customerPhone: options?.maskSensitive
      ? maskPhoneNumber(order.customerPhone)
      : order.customerPhone,
    deliveryAddress: options?.maskSensitive
      ? maskDeliveryAddress(order.deliveryAddress)
      : order.deliveryAddress,
    deliveryNotes: options?.maskSensitive ? null : order.deliveryNotes,
    subtotal: order.subtotal.toFixed(2),
    wholesaleSavings: order.wholesaleSavings.toFixed(2),
    deliveryFee: order.deliveryFee.toFixed(2),
    grandTotal: order.grandTotal.toFixed(2),
    stockReserved: order.stockReserved,
    cancelReason: order.cancelReason,
    handledByName: order.handledByUser?.fullName ?? null,
    linkedSaleId: order.sale?.id ?? null,
    linkedReceiptNumber: order.sale?.receiptNumber ?? null,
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
    };
  },

  async createPublicOrder(input: {
    tenantSlug: string;
    storeId: string;
    fulfillmentType: FulfillmentType;
    paymentMethod: PaymentMethod;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string | null;
    deliveryNotes: string | null;
    items: Array<{
      productId: string;
      productUnitId: string;
      qty: string;
    }>;
    ipAddress?: string | null;
  }): Promise<OnlineOrderDTO> {
    const slug = input.tenantSlug.trim().toLowerCase();
    const tenant = await prisma.tenant.findFirst({
      where: { slug, isActive: true },
    });
    if (!tenant) {
      throw new NotFoundError("Toko tidak ditemukan atau sedang nonaktif.");
    }

    const store = await prisma.store.findFirst({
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

    const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
    const products = await prisma.product.findMany({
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

    for (const rawItem of input.items) {
      const product = productMap.get(rawItem.productId);
      if (!product) {
        throw new AppError(
          "Salah satu produk di keranjang tidak lagi tersedia di etalase.",
          400,
        );
      }

      const unit = product.units.find((u) => u.id === rawItem.productUnitId);
      if (!unit) {
        throw new AppError(
          `Satuan untuk produk "${product.name}" tidak valid.`,
          400,
        );
      }

      const qtyDec = new Decimal(rawItem.qty);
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
      const prevReq = requestedBaseByProduct.get(product.id) ?? new Decimal(0);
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

    // Validasi stok tersedia online (qtyOnHand - reservedQty) untuk semua item
    for (const [productId, reqBase] of requestedBaseByProduct.entries()) {
      const product = productMap.get(productId)!;
      const sb = product.stockBalances[0];
      const available = computeAvailableOnlineQty(
        sb ? sb.qtyOnHand.toString() : "0",
        sb ? sb.reservedQty.toString() : "0",
      );
      if (available.lt(reqBase)) {
        throw new AppError(
          `Stok "${product.name}" tidak mencukupi (tersedia ${available.toFixed(0)} ${product.baseUnit}).`,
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

    const deliveryCalc = computeOnlineDeliveryFee({
      fulfillmentType: input.fulfillmentType,
      subtotal: subtotalDec.toFixed(2),
      baseDeliveryFee: store.deliveryFee.toFixed(2),
      freeDeliveryMinAmount: store.freeDeliveryMinAmount?.toFixed(2) ?? null,
    });

    const grandTotalDec = subtotalDec
      .plus(deliveryCalc.deliveryFee)
      .toDecimalPlaces(2);

    const created = await runWithTransactionRetry(async () => {
      return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const now = nowUtc();
        const dateSegment = getJakartaDateSegment(now).slice(2); // YYMMDD
        const orderNumber = `ORD-${store.code}-${dateSegment}-${generateRandomOrderTag(4)}`;
        const publicToken = generatePublicToken();

        const order = await tx.onlineOrder.create({
          data: {
            tenantId: tenant.id,
            storeId: store.id,
            orderNumber,
            publicToken,
            status: "NEW",
            fulfillmentType: input.fulfillmentType,
            paymentMethod: input.paymentMethod,
            paymentStatus: "UNPAID",
            customerName: input.customerName.trim(),
            customerPhone: input.customerPhone.trim(),
            deliveryAddress:
              input.fulfillmentType === "DELIVERY"
                ? input.deliveryAddress?.trim() || null
                : null,
            deliveryNotes: input.deliveryNotes?.trim() || null,
            subtotal: subtotalDec.toFixed(2),
            wholesaleSavings: savingsDec.toFixed(2),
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

    return serializeOrder(created, { includePublicToken: true });
  },

  async findPublicOrderByNumber(
    orderNumber: string,
    token?: string | null,
  ): Promise<OnlineOrderDTO | null> {
    const order = await prisma.onlineOrder.findUnique({
      where: { orderNumber: orderNumber.trim().toUpperCase() },
      include: ORDER_INCLUDE,
    });
    if (!order) return null;

    const hasValidToken = Boolean(token && token === order.publicToken);
    return serializeOrder(order, {
      includePublicToken: false,
      maskSensitive: !hasValidToken,
    });
  },

  async listOrders(params: {
    tenantId: string;
    storeId: string;
    status?: OnlineOrderStatus | "ALL";
    search?: string;
    limit?: number;
  }): Promise<{ orders: OnlineOrderDTO[]; stats: OnlineOrderListStatsDTO }> {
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
        serializeOrder(o, { includePublicToken: true, maskSensitive: false }),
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
                `Stok tersedia untuk "${itemName}" tidak cukup untuk dikonfirmasi (tersedia ${available.toFixed(0)}).`,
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
          }

          nextStockReserved = true;
        }

        const updatedOrder = await tx.onlineOrder.update({
          where: { id: order.id },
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

    return serializeOrder(updated, {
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
          }
        }

        const now = nowUtc();
        const updatedOrder = await tx.onlineOrder.update({
          where: { id: order.id },
          data: {
            status: "CANCELLED",
            stockReserved: false,
            cancelReason: input.reason.trim(),
            handledByUserId: input.actorUserId,
            cancelledAt: now,
          },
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

    return serializeOrder(cancelled, {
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

        // 2. Kaitkan ke shift kasir terbuka pada terminal tersebut jika ada
        const openShift = await tx.cashierShift.findFirst({
          where: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            deviceId: resolvedDevice.id,
            status: "OPEN",
          },
          orderBy: { openedAt: "desc" },
          select: { id: true },
        });

        // 3. Kaitkan atau buat profil pelanggan dari nomor WhatsApp pemesan
        let customerId = order.customerId;
        if (!customerId) {
          const existingCust = await tx.customer.findFirst({
            where: {
              tenantId: input.tenantId,
              phoneWhatsapp: order.customerPhone,
            },
            select: { id: true },
          });

          if (existingCust) {
            customerId = existingCust.id;
          } else {
            const custCount = await tx.customer.count({
              where: { tenantId: input.tenantId },
            });
            const custCode = `CUST-${String(custCount + 1).padStart(4, "0")}`;
            const createdCust = await tx.customer.create({
              data: {
                tenantId: input.tenantId,
                code: custCode,
                name: order.customerName,
                phoneWhatsapp: order.customerPhone,
                address: order.deliveryAddress,
                isActive: true,
              },
            });
            customerId = createdCust.id;
          }
        }

        // 4. Hitung nomor struk resmi INV-{STORE}-{YYYYMMDD}-{DEVICE}-{0001}
        const now = nowUtc();
        const dateSegment = getJakartaDateSegment(now);
        const receiptPrefix = `INV-${order.store.code}-${dateSegment}-${resolvedDevice.deviceCode}-`;
        const lastSale = await tx.sale.findFirst({
          where: {
            tenantId: input.tenantId,
            receiptNumber: { startsWith: receiptPrefix },
          },
          orderBy: { receiptNumber: "desc" },
          select: { receiptNumber: true },
        });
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
          stockBalanceId: string;
        }> = [];

        for (const [productId, totalQtyBase] of qtyByProduct.entries()) {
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
              `Stok "${itemName}" tidak mencukupi untuk menyelesaikan pesanan (stok fisik ${beforeDec.toFixed(0)}).`,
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
            stockBalanceId: sb.id,
          });
        }

        // 6. Buat record Sale (channel = "ONLINE") + SaleItem + SalePayment
        const sale = await tx.sale.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            deviceId: resolvedDevice.id,
            shiftId: openShift?.id ?? null,
            cashierUserId: input.actorUserId,
            customerId,
            receiptNumber,
            channel: "ONLINE",
            onlineOrderId: order.id,
            status: "COMPLETED",
            paymentStatus: "PAID",
            subtotal: order.subtotal.toFixed(2),
            discountTotal: "0.00",
            taxTotal: "0.00",
            grandTotal: order.grandTotal.toFixed(2),
            paidTotal: order.grandTotal.toFixed(2),
            changeTotal: "0.00",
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
        const updatedOrder = await tx.onlineOrder.update({
          where: { id: order.id },
          data: {
            status: "COMPLETED",
            paymentMethod: finalPaymentMethod,
            paymentStatus: "PAID",
            paymentReference: finalPaymentRef,
            customerId,
            stockReserved: false,
            handledByUserId: input.actorUserId,
            completedAt: now,
          },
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
              shiftId: openShift?.id ?? null,
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return updatedOrder;
      });
    });

    return serializeOrder(completed, {
      includePublicToken: true,
      maskSensitive: false,
    });
  },
};
