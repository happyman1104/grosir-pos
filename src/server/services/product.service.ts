import Decimal from "decimal.js";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import {
  productRepository,
  type UpsertPriceTierInput,
  type UpsertProductUnitInput,
} from "@/server/repositories/product.repository";
import { productImageStorage } from "@/server/storage/image-storage";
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
  expectedVersion?: number;
  units: UpsertProductUnitInput[];
  priceTiers: UpsertPriceTierInput[];
}

function validateProductImageUrlTenant(
  tenantId: string,
  imageUrl: string | null | undefined,
): void {
  const clean = imageUrl?.trim();
  if (!clean) return;
  if (
    clean.startsWith("/api/uploads/products/") &&
    !clean.startsWith(`/api/uploads/products/${tenantId}/`)
  ) {
    throw new AppError("URL foto produk tidak valid untuk tenant ini.", 400);
  }
}

export function normalizeAndValidateUnits(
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
      unitName: cleanBaseUnit,
      barcode: units[existingBaseIdx].barcode?.trim() || productBarcode,
      factorToBase: "1.000",
      sellPrice: baseSellPrice,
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

export function validatePriceTiersLogic(
  normalizedUnits: readonly Pick<UpsertProductUnitInput, "unitName">[],
  priceTiers: readonly UpsertPriceTierInput[],
): void {
  const validUnitNames = new Set(
    normalizedUnits.map((u) => u.unitName.trim().toLowerCase()),
  );

  const grouped = new Map<
    string,
    Array<{
      unitName: string;
      minQty: Decimal;
      maxQty: Decimal | null;
      rawMinQty: string;
      rawMaxQty: string | null;
    }>
  >();

  for (const tier of priceTiers) {
    const unitKey = tier.unitName.trim().toLowerCase();
    if (!validUnitNames.has(unitKey)) {
      throw new AppError(
        `Satuan "${tier.unitName}" pada tier harga grosir tidak ditemukan dalam daftar satuan produk.`,
        400,
      );
    }

    const minQty = new Decimal(tier.minQty);
    if (minQty.lte(0)) {
      throw new AppError(
        `Minimal kuantitas (${tier.minQty}) pada tier harga harus lebih besar dari 0.`,
        400,
      );
    }

    let maxQty: Decimal | null = null;
    if (
      tier.maxQty !== null &&
      tier.maxQty !== undefined &&
      tier.maxQty !== ""
    ) {
      maxQty = new Decimal(tier.maxQty);
      if (maxQty.lt(minQty)) {
        throw new AppError(
          `Maksimal kuantitas (${tier.maxQty}) tidak boleh lebih kecil dari minimal kuantitas (${tier.minQty}) pada tier harga.`,
          400,
        );
      }
    }

    const scopeKey = tier.storeSpecific ? "STORE" : "GLOBAL";
    const groupKey = `${unitKey}::${scopeKey}`;
    const list = grouped.get(groupKey) ?? [];
    list.push({
      unitName: tier.unitName.trim(),
      minQty,
      maxQty,
      rawMinQty: tier.minQty,
      rawMaxQty: maxQty ? tier.maxQty ?? null : null,
    });
    grouped.set(groupKey, list);
  }

  for (const entries of grouped.values()) {
    if (entries.length <= 1) continue;

    entries.sort((a, b) => {
      const cmpMin = a.minQty.comparedTo(b.minQty);
      if (cmpMin !== 0) return cmpMin;
      if (a.maxQty === null && b.maxQty === null) return 0;
      if (a.maxQty === null) return 1;
      if (b.maxQty === null) return -1;
      return a.maxQty.comparedTo(b.maxQty);
    });

    for (let i = 1; i < entries.length; i++) {
      const prev = entries[i - 1];
      const curr = entries[i];

      if (prev.minQty.eq(curr.minQty)) {
        throw new AppError(
          `Minimal kuantitas (${curr.rawMinQty}) duplikat untuk satuan "${curr.unitName}" pada tier harga grosir.`,
          400,
        );
      }

      if (prev.maxQty === null || curr.minQty.lte(prev.maxQty)) {
        throw new AppError(
          `Rentang kuantitas tier harga untuk satuan "${curr.unitName}" saling tumpang tindih. Pastikan batas maksimal tier sebelumnya lebih kecil dari minimal tier berikutnya.`,
          400,
        );
      }
    }
  }
}

export const validatePriceTiers = validatePriceTiersLogic;

export const productService = {
  async listProducts(
    auth: VerifiedAuthContext,
    params?: {
      search?: string;
      includeInactive?: boolean;
      limit?: number;
      offset?: number;
    },
  ) {
    return productRepository.listByTenantAndStore({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      search: params?.search,
      includeInactive: params?.includeInactive,
      limit: params?.limit,
      offset: params?.offset,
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
    validateProductImageUrlTenant(auth.tenant.id, input.imageUrl);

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
    validatePriceTiersLogic(normalizedUnits, input.priceTiers);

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

    if (
      input.expectedVersion !== undefined &&
      input.expectedVersion !== existing.version
    ) {
      throw new ConflictError(
        "Data produk telah diubah pengguna lain. Muat ulang lalu coba lagi.",
      );
    }

    const nextImageUrl =
      input.imageUrl !== undefined
        ? input.imageUrl?.trim() || null
        : existing.imageUrl;
    validateProductImageUrlTenant(auth.tenant.id, nextImageUrl);

    const nextBaseUnit = input.baseUnit.toUpperCase().trim();
    if (nextBaseUnit !== existing.baseUnit.toUpperCase().trim()) {
      const locked = await productRepository.hasBaseUnitLockHistory(
        auth.tenant.id,
        productId,
      );
      if (locked) {
        throw new AppError(
          "Satuan dasar tidak dapat diubah karena produk sudah memiliki riwayat mutasi stok, transaksi penjualan, atau saldo stok aktif.",
          400,
        );
      }
    }

    const nextIsActive = input.isActive ?? existing.isActive;
    if (!nextIsActive) {
      const blocked = await productRepository.hasActiveDeactivationBlocker(
        auth.tenant.id,
        productId,
      );
      if (blocked) {
        throw new AppError(
          "Produk tidak dapat dinonaktifkan karena masih memiliki stok yang dipesan atau pesanan online yang belum selesai.",
          400,
        );
      }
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
    validatePriceTiersLogic(normalizedUnits, input.priceTiers);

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

    const updated = await productRepository.updateProduct({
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
      imageUrl: nextImageUrl,
      isOnlineVisible: input.isOnlineVisible ?? existing.isOnlineVisible,
      baseUnit: input.baseUnit,
      isWeighable: input.isWeighable,
      costPrice: input.costPrice,
      baseSellPrice: input.baseSellPrice,
      minStockAlert: input.minStockAlert,
      isActive: nextIsActive,
      expectedVersion: input.expectedVersion,
      units: normalizedUnits,
      priceTiers: input.priceTiers,
      ipAddress,
    });

    if (existing.imageUrl && existing.imageUrl !== updated.imageUrl) {
      await productImageStorage.deleteProductImageByUrl(
        auth.tenant.id,
        existing.imageUrl,
      );
    }

    return updated;
  },

  async setProductStatus(
    auth: VerifiedAuthContext,
    productId: string,
    isActive: boolean,
    ipAddress?: string | null,
  ) {
    return productRepository.setProductStatus({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      productId,
      isActive,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
    });
  },
};
