import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { prisma } from "@/infrastructure/database/prisma";
import { nowUtc } from "@/lib/date";
import type { ProductCatalogItemDTO } from "@/types/inventory";

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: {
    units: true;
    priceTiers: true;
    stockBalances: true;
  };
}>;

export interface UpsertProductUnitInput {
  id?: string;
  unitName: string;
  barcode?: string | null;
  factorToBase: string;
  sellPrice: string;
  isBaseUnit: boolean;
  isDefaultSaleUnit: boolean;
}

export interface UpsertPriceTierInput {
  unitName: string;
  minQty: string;
  maxQty?: string | null;
  price: string;
  tierLabel?: string | null;
  storeSpecific?: boolean;
}

function serializeProduct(
  product: ProductWithRelations,
  storeId: string,
): ProductCatalogItemDTO {
  const storeStock =
    product.stockBalances.find((sb) => sb.storeId === storeId) ?? null;

  return {
    id: product.id,
    sku: product.sku,
    barcode: product.barcode,
    name: product.name,
    category: product.category,
    description: product.description,
    imageUrl: product.imageUrl,
    isOnlineVisible: product.isOnlineVisible,
    baseUnit: product.baseUnit,
    isWeighable: product.isWeighable,
    costPrice: product.costPrice.toFixed(2),
    baseSellPrice: product.baseSellPrice.toFixed(2),
    minStockAlert: product.minStockAlert.toFixed(3),
    isActive: product.isActive,
    version: product.version,
    updatedAt: product.updatedAt.toISOString(),
    units: product.units
      .filter((u) => u.isActive)
      .sort((a, b) =>
        new Decimal(a.factorToBase.toString()).comparedTo(
          new Decimal(b.factorToBase.toString()),
        ),
      )
      .map((u) => ({
        id: u.id,
        productId: u.productId,
        unitName: u.unitName,
        barcode: u.barcode,
        factorToBase: u.factorToBase.toFixed(3),
        sellPrice: u.sellPrice.toFixed(2),
        isBaseUnit: u.isBaseUnit,
        isDefaultSaleUnit: u.isDefaultSaleUnit,
        isActive: u.isActive,
      })),
    priceTiers: product.priceTiers
      .filter((t) => t.isActive && (!t.storeId || t.storeId === storeId))
      .sort((a, b) =>
        new Decimal(a.minQty.toString()).comparedTo(
          new Decimal(b.minQty.toString()),
        ),
      )
      .map((t) => ({
        id: t.id,
        storeId: t.storeId,
        productId: t.productId,
        productUnitId: t.productUnitId,
        minQty: t.minQty.toFixed(3),
        maxQty: t.maxQty ? t.maxQty.toFixed(3) : null,
        price: t.price.toFixed(2),
        tierLabel: t.tierLabel,
        isActive: t.isActive,
      })),
    stockBalance: storeStock
      ? {
          id: storeStock.id,
          storeId: storeStock.storeId,
          productId: storeStock.productId,
          qtyOnHand: storeStock.qtyOnHand.toFixed(3),
          reservedQty: storeStock.reservedQty.toFixed(3),
          hasShortage: storeStock.hasShortage,
          version: storeStock.version,
          updatedAt: storeStock.updatedAt.toISOString(),
        }
      : null,
  };
}

export const productRepository = {
  async listByTenantAndStore(params: {
    tenantId: string;
    storeId: string;
    search?: string;
    includeInactive?: boolean;
  }): Promise<ProductCatalogItemDTO[]> {
    const keyword = params.search?.trim();

    const products = await prisma.product.findMany({
      where: {
        tenantId: params.tenantId,
        ...(params.includeInactive ? {} : { isActive: true }),
        ...(keyword
          ? {
              OR: [
                { name: { contains: keyword } },
                { sku: { contains: keyword } },
                { barcode: { contains: keyword } },
                { category: { contains: keyword } },
                {
                  units: {
                    some: {
                      isActive: true,
                      barcode: { contains: keyword },
                    },
                  },
                },
              ],
            }
          : {}),
      },
      include: {
        units: true,
        priceTiers: true,
        stockBalances: {
          where: { storeId: params.storeId },
        },
      },
      orderBy: [{ name: "asc" }],
    });

    return products.map((p) => serializeProduct(p, params.storeId));
  },

  async findById(
    tenantId: string,
    storeId: string,
    productId: string,
  ): Promise<ProductCatalogItemDTO | null> {
    const product = await prisma.product.findFirst({
      where: {
        id: productId,
        tenantId,
      },
      include: {
        units: true,
        priceTiers: true,
        stockBalances: {
          where: { storeId },
        },
      },
    });

    return product ? serializeProduct(product, storeId) : null;
  },

  async findBySku(tenantId: string, sku: string) {
    return prisma.product.findUnique({
      where: {
        tenantId_sku: {
          tenantId,
          sku: sku.toUpperCase().trim(),
        },
      },
    });
  },

  async findConflictingBarcode(
    tenantId: string,
    barcode: string,
    excludeProductId?: string,
  ) {
    const cleanBarcode = barcode.trim();
    if (!cleanBarcode) return null;

    const existingProduct = await prisma.product.findFirst({
      where: {
        tenantId,
        barcode: cleanBarcode,
        ...(excludeProductId ? { id: { not: excludeProductId } } : {}),
      },
    });
    if (existingProduct) return existingProduct;

    const existingUnit = await prisma.productUnit.findFirst({
      where: {
        tenantId,
        barcode: cleanBarcode,
        ...(excludeProductId ? { productId: { not: excludeProductId } } : {}),
      },
    });
    return existingUnit;
  },

  async createProduct(input: {
    tenantId: string;
    storeId: string;
    actorUserId: string;
    deviceId: string | null;
    sku: string;
    barcode: string | null;
    name: string;
    category: string;
    description: string | null;
    imageUrl: string | null;
    isOnlineVisible: boolean;
    baseUnit: string;
    isWeighable: boolean;
    costPrice: string;
    baseSellPrice: string;
    minStockAlert: string;
    initialStockQty: string;
    units: UpsertProductUnitInput[];
    priceTiers: UpsertPriceTierInput[];
    ipAddress?: string | null;
  }): Promise<ProductCatalogItemDTO> {
    const createdId = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const now = nowUtc();

        const product = await tx.product.create({
          data: {
            tenantId: input.tenantId,
            sku: input.sku.toUpperCase().trim(),
            barcode: input.barcode,
            name: input.name.trim(),
            category: input.category.trim() || "UMUM",
            description: input.description,
            imageUrl: input.imageUrl,
            isOnlineVisible: input.isOnlineVisible,
            baseUnit: input.baseUnit.toUpperCase().trim(),
            isWeighable: input.isWeighable,
            costPrice: new Decimal(input.costPrice).toFixed(2),
            baseSellPrice: new Decimal(input.baseSellPrice).toFixed(2),
            minStockAlert: new Decimal(input.minStockAlert).toFixed(3),
            isActive: true,
            version: 1,
          },
        });

        const unitNameToId = new Map<string, string>();
        const createdUnits = [];

        for (const u of input.units) {
          const createdUnit = await tx.productUnit.create({
            data: {
              tenantId: input.tenantId,
              productId: product.id,
              unitName: u.unitName.trim(),
              barcode: u.barcode?.trim() || null,
              factorToBase: new Decimal(u.factorToBase).toFixed(3),
              sellPrice: new Decimal(u.sellPrice).toFixed(2),
              isBaseUnit: u.isBaseUnit,
              isDefaultSaleUnit: u.isDefaultSaleUnit,
              isActive: true,
            },
          });
          unitNameToId.set(createdUnit.unitName.toLowerCase(), createdUnit.id);
          createdUnits.push(createdUnit);
        }

        const createdTiers = [];
        for (const t of input.priceTiers) {
          const unitId = unitNameToId.get(t.unitName.trim().toLowerCase());
          if (!unitId) {
            throw new Error(
              `Satuan "${t.unitName}" pada tier harga tidak valid.`,
            );
          }
          const createdTier = await tx.productPriceTier.create({
            data: {
              tenantId: input.tenantId,
              storeId: t.storeSpecific ? input.storeId : null,
              productId: product.id,
              productUnitId: unitId,
              minQty: new Decimal(t.minQty).toFixed(3),
              maxQty: t.maxQty ? new Decimal(t.maxQty).toFixed(3) : null,
              price: new Decimal(t.price).toFixed(2),
              tierLabel: t.tierLabel?.trim() || null,
              isActive: true,
            },
          });
          createdTiers.push(createdTier);
        }

        // Inisialisasi StockBalance untuk outlet aktif
        const initQty = new Decimal(input.initialStockQty).toDecimalPlaces(3);
        const stockBalance = await tx.stockBalance.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            productId: product.id,
            qtyOnHand: initQty.toFixed(3),
            reservedQty: "0.000",
            hasShortage: initQty.isNegative(),
            version: 1,
          },
        });

        if (!initQty.isZero()) {
          await tx.stockMovement.create({
            data: {
              tenantId: input.tenantId,
              storeId: input.storeId,
              productId: product.id,
              movementType: "OPENING_STOCK",
              qtyDeltaBase: initQty.toFixed(3),
              qtyBeforeBase: "0.000",
              qtyAfterBase: initQty.toFixed(3),
              unitCost: new Decimal(input.costPrice).toFixed(2),
              referenceType: "INITIAL",
              referenceId: product.id,
              deviceId: input.deviceId,
              createdByUserId: input.actorUserId,
              notes: "Stok awal saat pembuatan produk",
              occurredAt: now,
            },
          });
        }

        // Catat SyncChange agar siap untuk Phase 5 Offline Sync Pull
        await tx.syncChange.create({
          data: {
            tenantId: input.tenantId,
            storeId: null,
            entityType: "PRODUCT",
            entityId: product.id,
            changeType: "UPSERT",
            payload: JSON.stringify(product),
            changedAt: now,
          },
        });

        for (const u of createdUnits) {
          await tx.syncChange.create({
            data: {
              tenantId: input.tenantId,
              storeId: null,
              entityType: "PRODUCT_UNIT",
              entityId: u.id,
              changeType: "UPSERT",
              payload: JSON.stringify(u),
              changedAt: now,
            },
          });
        }

        for (const tier of createdTiers) {
          await tx.syncChange.create({
            data: {
              tenantId: input.tenantId,
              storeId: tier.storeId,
              entityType: "PRICE_TIER",
              entityId: tier.id,
              changeType: "UPSERT",
              payload: JSON.stringify(tier),
              changedAt: now,
            },
          });
        }

        await tx.syncChange.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            entityType: "STOCK_BALANCE",
            entityId: stockBalance.id,
            changeType: "UPSERT",
            payload: JSON.stringify(stockBalance),
            changedAt: now,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: input.tenantId,
            storeId: input.storeId,
            actorUserId: input.actorUserId,
            deviceId: input.deviceId,
            action: "PRODUCT_CREATED",
            entityType: "PRODUCT",
            entityId: product.id,
            metadata: JSON.stringify({
              sku: product.sku,
              name: product.name,
              unitCount: createdUnits.length,
              initialStockQty: initQty.toFixed(3),
            }),
            ipAddress: input.ipAddress ?? null,
          },
        });

        return product.id;
      },
    );

    const created = await this.findById(
      input.tenantId,
      input.storeId,
      createdId,
    );
    if (!created) {
      throw new Error("Gagal memuat produk yang baru dibuat.");
    }
    return created;
  },

  async updateProduct(input: {
    tenantId: string;
    storeId: string;
    productId: string;
    actorUserId: string;
    deviceId: string | null;
    sku: string;
    barcode: string | null;
    name: string;
    category: string;
    description: string | null;
    imageUrl: string | null;
    isOnlineVisible: boolean;
    baseUnit: string;
    isWeighable: boolean;
    costPrice: string;
    baseSellPrice: string;
    minStockAlert: string;
    isActive: boolean;
    units: UpsertProductUnitInput[];
    priceTiers: UpsertPriceTierInput[];
    ipAddress?: string | null;
  }): Promise<ProductCatalogItemDTO> {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const now = nowUtc();

      const updatedProduct = await tx.product.update({
        where: { id: input.productId },
        data: {
          sku: input.sku.toUpperCase().trim(),
          barcode: input.barcode,
          name: input.name.trim(),
          category: input.category.trim() || "UMUM",
          description: input.description,
          imageUrl: input.imageUrl,
          isOnlineVisible: input.isOnlineVisible,
          baseUnit: input.baseUnit.toUpperCase().trim(),
          isWeighable: input.isWeighable,
          costPrice: new Decimal(input.costPrice).toFixed(2),
          baseSellPrice: new Decimal(input.baseSellPrice).toFixed(2),
          minStockAlert: new Decimal(input.minStockAlert).toFixed(3),
          isActive: input.isActive,
          version: { increment: 1 },
        },
      });

      const existingUnits = await tx.productUnit.findMany({
        where: {
          tenantId: input.tenantId,
          productId: input.productId,
        },
      });

      const retainedUnitIds = new Set<string>();
      const incomingUnitNames = new Set(
        input.units.map((u) => u.unitName.trim().toLowerCase()),
      );
      const matchedPairs: Array<{
        inputUnit: UpsertProductUnitInput;
        existingUnit: (typeof existingUnits)[number] | undefined;
      }> = [];

      for (const u of input.units) {
        const cleanUnitName = u.unitName.trim();
        const matchedExisting =
          (u.id
            ? existingUnits.find(
                (eu) => eu.id === u.id && !retainedUnitIds.has(eu.id),
              )
            : undefined) ??
          existingUnits.find(
            (eu) =>
              !retainedUnitIds.has(eu.id) &&
              eu.unitName.toLowerCase() === cleanUnitName.toLowerCase(),
          );

        if (matchedExisting) {
          retainedUnitIds.add(matchedExisting.id);
        }
        matchedPairs.push({ inputUnit: u, existingUnit: matchedExisting });
      }

      // 1. Soft-deactivate satuan lama yang dihapus SEBELUM create/update (cegah P2002 barcode & unitName)
      for (const oldUnit of existingUnits) {
        if (!retainedUnitIds.has(oldUnit.id)) {
          const nameCollides = incomingUnitNames.has(
            oldUnit.unitName.toLowerCase(),
          );
          if (oldUnit.isActive || oldUnit.barcode !== null || nameCollides) {
            const archivedName = nameCollides
              ? `${oldUnit.unitName.slice(0, 36)}__off_${oldUnit.id.slice(0, 6)}`
              : oldUnit.unitName;
            const deactivated = await tx.productUnit.update({
              where: { id: oldUnit.id },
              data: {
                isActive: false,
                barcode: null,
                ...(nameCollides ? { unitName: archivedName } : {}),
              },
            });
            await tx.syncChange.create({
              data: {
                tenantId: input.tenantId,
                storeId: null,
                entityType: "PRODUCT_UNIT",
                entityId: deactivated.id,
                changeType: "UPSERT",
                payload: JSON.stringify(deactivated),
                changedAt: now,
              },
            });
          }
        }
      }

      // 2. Kosongkan sementara barcode satuan yang berubah agar swap barcode antar satuan tidak bentrok
      for (const { inputUnit, existingUnit } of matchedPairs) {
        if (!existingUnit) continue;
        const nextBarcode = inputUnit.barcode?.trim() || null;
        if (existingUnit.barcode && existingUnit.barcode !== nextBarcode) {
          await tx.productUnit.update({
            where: { id: existingUnit.id },
            data: { barcode: null },
          });
        }
      }

      // 3. Perbarui satuan yang dipertahankan & buat satuan baru
      const unitNameToId = new Map<string, string>();
      for (const { inputUnit: u, existingUnit: matchedExisting } of matchedPairs) {
        const cleanUnitName = u.unitName.trim();

        if (matchedExisting) {
          const updatedUnit = await tx.productUnit.update({
            where: { id: matchedExisting.id },
            data: {
              unitName: cleanUnitName,
              barcode: u.barcode?.trim() || null,
              factorToBase: new Decimal(u.factorToBase).toFixed(3),
              sellPrice: new Decimal(u.sellPrice).toFixed(2),
              isBaseUnit: u.isBaseUnit,
              isDefaultSaleUnit: u.isDefaultSaleUnit,
              isActive: true,
            },
          });
          unitNameToId.set(updatedUnit.unitName.toLowerCase(), updatedUnit.id);

          await tx.syncChange.create({
            data: {
              tenantId: input.tenantId,
              storeId: null,
              entityType: "PRODUCT_UNIT",
              entityId: updatedUnit.id,
              changeType: "UPSERT",
              payload: JSON.stringify(updatedUnit),
              changedAt: now,
            },
          });
        } else {
          const newUnit = await tx.productUnit.create({
            data: {
              tenantId: input.tenantId,
              productId: input.productId,
              unitName: cleanUnitName,
              barcode: u.barcode?.trim() || null,
              factorToBase: new Decimal(u.factorToBase).toFixed(3),
              sellPrice: new Decimal(u.sellPrice).toFixed(2),
              isBaseUnit: u.isBaseUnit,
              isDefaultSaleUnit: u.isDefaultSaleUnit,
              isActive: true,
            },
          });
          unitNameToId.set(newUnit.unitName.toLowerCase(), newUnit.id);

          await tx.syncChange.create({
            data: {
              tenantId: input.tenantId,
              storeId: null,
              entityType: "PRODUCT_UNIT",
              entityId: newUnit.id,
              changeType: "UPSERT",
              payload: JSON.stringify(newUnit),
              changedAt: now,
            },
          });
        }
      }

      // Perbarui daftar harga grosir bertingkat
      const oldTiers = await tx.productPriceTier.findMany({
        where: {
          tenantId: input.tenantId,
          productId: input.productId,
          OR: [{ storeId: null }, { storeId: input.storeId }],
        },
      });

      if (oldTiers.length > 0) {
        await tx.productPriceTier.deleteMany({
          where: {
            id: { in: oldTiers.map((t) => t.id) },
          },
        });

        for (const ot of oldTiers) {
          await tx.syncChange.create({
            data: {
              tenantId: input.tenantId,
              storeId: ot.storeId,
              entityType: "PRICE_TIER",
              entityId: ot.id,
              changeType: "DELETE",
              payload: JSON.stringify({ id: ot.id }),
              changedAt: now,
            },
          });
        }
      }

      for (const t of input.priceTiers) {
        const unitId = unitNameToId.get(t.unitName.trim().toLowerCase());
        if (!unitId) {
          throw new Error(
            `Satuan "${t.unitName}" pada tier harga tidak valid.`,
          );
        }
        const createdTier = await tx.productPriceTier.create({
          data: {
            tenantId: input.tenantId,
            storeId: t.storeSpecific ? input.storeId : null,
            productId: input.productId,
            productUnitId: unitId,
            minQty: new Decimal(t.minQty).toFixed(3),
            maxQty: t.maxQty ? new Decimal(t.maxQty).toFixed(3) : null,
            price: new Decimal(t.price).toFixed(2),
            tierLabel: t.tierLabel?.trim() || null,
            isActive: true,
          },
        });

        await tx.syncChange.create({
          data: {
            tenantId: input.tenantId,
            storeId: createdTier.storeId,
            entityType: "PRICE_TIER",
            entityId: createdTier.id,
            changeType: "UPSERT",
            payload: JSON.stringify(createdTier),
            changedAt: now,
          },
        });
      }

      await tx.syncChange.create({
        data: {
          tenantId: input.tenantId,
          storeId: null,
          entityType: "PRODUCT",
          entityId: updatedProduct.id,
          changeType: "UPSERT",
          payload: JSON.stringify(updatedProduct),
          changedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: input.tenantId,
          storeId: input.storeId,
          actorUserId: input.actorUserId,
          deviceId: input.deviceId,
          action: "PRODUCT_UPDATED",
          entityType: "PRODUCT",
          entityId: updatedProduct.id,
          metadata: JSON.stringify({
            sku: updatedProduct.sku,
            name: updatedProduct.name,
            isActive: updatedProduct.isActive,
          }),
          ipAddress: input.ipAddress ?? null,
        },
      });
    });

    const updated = await this.findById(
      input.tenantId,
      input.storeId,
      input.productId,
    );
    if (!updated) {
      throw new Error("Produk tidak ditemukan setelah pembaruan.");
    }
    return updated;
  },
};
