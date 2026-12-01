import Decimal from "decimal.js";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import {
  productRepository,
  type UpsertPriceTierInput,
  type UpsertProductUnitInput,
} from "@/server/repositories/product.repository";
import type { VerifiedAuthContext } from "@/types/auth";

export interface SaveProductInput {
  sku: string;
  barcode?: string | null;
  name: string;
  category?: string;
  description?: string | null;
  imageUrl?: string | null;
  isOnlineVisible?: boolean;
  baseUnit: string;
  isWeighable: boolean;
  costPrice: string;
  baseSellPrice: string;
  minStockAlert: string;
  initialStockQty?: string;
  isActive?: boolean;
  units: UpsertProductUnitInput[];
  priceTiers: UpsertPriceTierInput[];
}

function normalizeAndValidateUnits(
  baseUnit: string,
  baseSellPrice: string,
  productBarcode: string | null,
  rawUnits: UpsertProductUnitInput[],
): UpsertProductUnitInput[] {
  const cleanBaseUnit = baseUnit.toUpperCase().trim();
  const units = [...rawUnits];

  // Pastikan satuan dasar selalu ada dengan factorToBase = 1
  const existingBaseIdx = units.findIndex(
    (u) =>
      u.isBaseUnit ||
      u.unitName.trim().toLowerCase() === cleanBaseUnit.toLowerCase(),
  );

  if (existingBaseIdx === -1) {
    units.unshift({
      unitName: cleanBaseUnit,
      barcode: productBarcode,
      factorToBase: "1.000",
      sellPrice: baseSellPrice,
      isBaseUnit: true,
      isDefaultSaleUnit: units.length === 0,
    });
  } else {
    units[existingBaseIdx] = {
      ...units[existingBaseIdx],
      unitName: units[existingBaseIdx].unitName.trim() || cleanBaseUnit,
      barcode: units[existingBaseIdx].barcode?.trim() || productBarcode,
      factorToBase: "1.000",
      isBaseUnit: true,
    };
  }

  // Pastikan hanya ada 1 base unit dan minimal 1 default sale unit
  let hasDefaultSale = false;
  const seenNames = new Set<string>();
  const seenBarcodes = new Set<string>();

  const normalized = units.map((u, idx) => {
    const isBase = idx === (existingBaseIdx === -1 ? 0 : existingBaseIdx);
    const nameKey = u.unitName.trim().toLowerCase();

    if (seenNames.has(nameKey)) {
      throw new AppError(
        `Nama satuan "${u.unitName}" tidak boleh duplikat dalam satu produk.`,
        400,
      );
    }
    seenNames.add(nameKey);

    const cleanBarcode = u.barcode?.trim() || null;
    if (cleanBarcode) {
      if (seenBarcodes.has(cleanBarcode)) {
        throw new AppError(
          `Barcode satuan "${cleanBarcode}" duplikat pada produk yang sama.`,
          400,
        );
      }
      seenBarcodes.add(cleanBarcode);
    }

    const factor = new Decimal(u.factorToBase);
    if (factor.lte(0)) {
      throw new AppError(
        `Faktor konversi satuan "${u.unitName}" harus lebih besar dari 0.`,
        400,
      );
    }

    const isDefault = u.isDefaultSaleUnit && !hasDefaultSale;
    if (isDefault) hasDefaultSale = true;

    return {
      ...u,
      unitName: u.unitName.trim(),
      barcode: cleanBarcode,
      factorToBase: isBase ? "1.000" : factor.toFixed(3),
      sellPrice: new Decimal(u.sellPrice).toFixed(2),
      isBaseUnit: isBase,
      isDefaultSaleUnit: isDefault,
    };
  });

  if (!hasDefaultSale && normalized.length > 0) {
    normalized[0].isDefaultSaleUnit = true;
  }

  return normalized;
}

function validatePriceTiers(
  normalizedUnits: readonly UpsertProductUnitInput[],
  priceTiers: readonly UpsertPriceTierInput[],
): void {
  const validUnitNames = new Set(
    normalizedUnits.map((u) => u.unitName.trim().toLowerCase()),
  );

  for (const tier of priceTiers) {
    const unitKey = tier.unitName.trim().toLowerCase();
    if (!validUnitNames.has(unitKey)) {
      throw new AppError(
        `Satuan "${tier.unitName}" pada tier harga grosir tidak ditemukan dalam daftar satuan produk.`,
        400,
      );
    }

    const minQty = new Decimal(tier.minQty);
    if (tier.maxQty !== null && tier.maxQty !== undefined && tier.maxQty !== "") {
      const maxQty = new Decimal(tier.maxQty);
      if (maxQty.lt(minQty)) {
        throw new AppError(
          `Maksimal kuantitas (${tier.maxQty}) tidak boleh lebih kecil dari minimal kuantitas (${tier.minQty}) pada tier harga.`,
          400,
        );
      }
    }
  }
}

export const productService = {
  async listProducts(
    auth: VerifiedAuthContext,
    params?: { search?: string; includeInactive?: boolean },
  ) {
    return productRepository.listByTenantAndStore({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      search: params?.search,
      includeInactive: params?.includeInactive,
    });
  },

  async getProductDetail(auth: VerifiedAuthContext, productId: string) {
    const product = await productRepository.findById(
      auth.tenant.id,
      auth.store.id,
      productId,
    );
    if (!product) {
      throw new NotFoundError("Produk tidak ditemukan.");
    }
    return product;
  },

  async createProduct(
    auth: VerifiedAuthContext,
    input: SaveProductInput,
    ipAddress?: string | null,
  ) {
    const normalizedSku = input.sku.toUpperCase().trim();
    const existingSku = await productRepository.findBySku(
      auth.tenant.id,
      normalizedSku,
    );
    if (existingSku) {
      throw new ConflictError(
        `SKU "${normalizedSku}" sudah digunakan produk lain.`,
      );
    }

    const cleanBarcode = input.barcode?.trim() || null;
    const normalizedUnits = normalizeAndValidateUnits(
      input.baseUnit,
      input.baseSellPrice,
      cleanBarcode,
      input.units,
    );
    validatePriceTiers(normalizedUnits, input.priceTiers);

    // Validasi keunikan seluruh barcode (produk & satuan) dalam satu tenant
    const barcodesToCheck = new Set<string>();
    if (cleanBarcode) barcodesToCheck.add(cleanBarcode);
    for (const u of normalizedUnits) {
      if (u.barcode) barcodesToCheck.add(u.barcode);
    }

    for (const bc of barcodesToCheck) {
      const conflict = await productRepository.findConflictingBarcode(
        auth.tenant.id,
        bc,
      );
      if (conflict) {
        throw new ConflictError(
          `Barcode "${bc}" sudah terdaftar pada produk lain di toko ini.`,
        );
      }
    }

    return productRepository.createProduct({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      sku: normalizedSku,
      barcode: cleanBarcode,
      name: input.name,
      category: input.category ?? "UMUM",
      description: input.description?.trim() || null,
      imageUrl: input.imageUrl?.trim() || null,
      isOnlineVisible: input.isOnlineVisible ?? true,
      baseUnit: input.baseUnit,
      isWeighable: input.isWeighable,
      costPrice: input.costPrice,
      baseSellPrice: input.baseSellPrice,
      minStockAlert: input.minStockAlert,
      initialStockQty: input.initialStockQty ?? "0",
      units: normalizedUnits,
      priceTiers: input.priceTiers,
      ipAddress,
    });
  },

  async updateProduct(
    auth: VerifiedAuthContext,
    productId: string,
    input: SaveProductInput,
    ipAddress?: string | null,
  ) {
    const existing = await productRepository.findById(
      auth.tenant.id,
      auth.store.id,
      productId,
    );
    if (!existing) {
      throw new NotFoundError("Produk tidak ditemukan.");
    }

    const normalizedSku = input.sku.toUpperCase().trim();
    if (normalizedSku !== existing.sku) {
      const skuTaken = await productRepository.findBySku(
        auth.tenant.id,
        normalizedSku,
      );
      if (skuTaken && skuTaken.id !== productId) {
        throw new ConflictError(
          `SKU "${normalizedSku}" sudah digunakan produk lain.`,
        );
      }
    }

    const cleanBarcode = input.barcode?.trim() || null;
    const normalizedUnits = normalizeAndValidateUnits(
      input.baseUnit,
      input.baseSellPrice,
      cleanBarcode,
      input.units,
    );
    validatePriceTiers(normalizedUnits, input.priceTiers);

    const barcodesToCheck = new Set<string>();
    if (cleanBarcode) barcodesToCheck.add(cleanBarcode);
    for (const u of normalizedUnits) {
      if (u.barcode) barcodesToCheck.add(u.barcode);
    }

    for (const bc of barcodesToCheck) {
      const conflict = await productRepository.findConflictingBarcode(
        auth.tenant.id,
        bc,
        productId,
      );
      if (conflict) {
        throw new ConflictError(
          `Barcode "${bc}" sudah terdaftar pada produk lain di toko ini.`,
        );
      }
    }

    return productRepository.updateProduct({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      productId,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      sku: normalizedSku,
      barcode: cleanBarcode,
      name: input.name,
      category: input.category ?? "UMUM",
      description: input.description?.trim() || null,
      imageUrl:
        input.imageUrl !== undefined
          ? input.imageUrl?.trim() || null
          : existing.imageUrl,
      isOnlineVisible: input.isOnlineVisible ?? existing.isOnlineVisible,
      baseUnit: input.baseUnit,
      isWeighable: input.isWeighable,
      costPrice: input.costPrice,
      baseSellPrice: input.baseSellPrice,
      minStockAlert: input.minStockAlert,
      isActive: input.isActive ?? existing.isActive,
      units: normalizedUnits,
      priceTiers: input.priceTiers,
      ipAddress,
    });
  },
};
