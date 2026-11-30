import Decimal from "decimal.js";
import { convertToBaseQty } from "@/features/inventory/pricing";
import type { TransferStockInput } from "@/features/inventory/schemas";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { inventoryRepository } from "@/server/repositories/inventory.repository";
import { productRepository } from "@/server/repositories/product.repository";
import type { VerifiedAuthContext } from "@/types/auth";
import type { StockMovementType } from "@/types/enums";

const INCOMING_MOVEMENT_TYPES: readonly StockMovementType[] = [
  "OPENING_STOCK",
  "PURCHASE_IN",
  "SALE_RETURN",
  "ADJUSTMENT_IN",
  "TRANSFER_IN",
];

export const inventoryService = {
  async recordStockAdjustment(
    auth: VerifiedAuthContext,
    input: {
      productId: string;
      productUnitId?: string | null;
      movementType: StockMovementType;
      qty: string;
      unitCost?: string | null;
      updateProductCost?: boolean;
      notes?: string | null;
      ipAddress?: string | null;
    },
  ) {
    const product = await productRepository.findById(
      auth.tenant.id,
      auth.store.id,
      input.productId,
    );
    if (!product) {
      throw new NotFoundError("Produk tidak ditemukan.");
    }

    const inputQty = new Decimal(input.qty);
    if (inputQty.lte(0)) {
      throw new AppError("Kuantitas mutasi harus lebih besar dari 0.", 400);
    }

    let factorToBase = "1.000";
    let unitLabel = product.baseUnit;

    if (input.productUnitId) {
      const selectedUnit = product.units.find(
        (u) => u.id === input.productUnitId,
      );
      if (!selectedUnit) {
        throw new AppError("Satuan produk tidak valid untuk barang ini.", 400);
      }
      factorToBase = selectedUnit.factorToBase;
      unitLabel = selectedUnit.unitName;
    }

    const absBaseQty = convertToBaseQty(inputQty.toString(), factorToBase);
    const isIncoming = INCOMING_MOVEMENT_TYPES.includes(input.movementType);
    const signedDeltaBase = isIncoming ? absBaseQty : absBaseQty.negated();

    const conversionNote =
      factorToBase !== "1.000"
        ? `[Input: ${inputQty.toString()} ${unitLabel} = ${absBaseQty.toFixed(3)} ${product.baseUnit}] `
        : "";

    const finalNotes = `${conversionNote}${input.notes?.trim() ?? ""}`.trim();

    return inventoryRepository.adjustStockAtomic({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      stockPolicy: auth.tenant.stockPolicy,
      productId: product.id,
      qtyDeltaBase: signedDeltaBase.toFixed(3),
      movementType: input.movementType,
      unitCost: input.unitCost ?? null,
      updateProductCost: input.updateProductCost ?? true,
      referenceType:
        input.movementType === "PURCHASE_IN"
          ? "PURCHASE"
          : input.movementType === "OPENING_STOCK"
            ? "INITIAL"
            : "ADJUSTMENT",
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      notes: finalNotes || null,
      ipAddress: input.ipAddress,
    });
  },

  async transferStock(
    auth: VerifiedAuthContext,
    input: TransferStockInput,
    ipAddress?: string | null,
  ) {
    if (auth.role !== "OWNER" && auth.role !== "ADMIN") {
      throw new ForbiddenError(
        "Hanya OWNER atau ADMIN yang dapat melakukan transfer stok antar cabang.",
      );
    }

    const product = await productRepository.findById(
      auth.tenant.id,
      auth.store.id,
      input.productId,
    );
    if (!product) {
      throw new NotFoundError("Produk tidak ditemukan.");
    }

    const inputQty = new Decimal(input.qty);
    if (inputQty.lte(0)) {
      throw new AppError("Kuantitas transfer harus lebih besar dari 0.", 400);
    }

    let factorToBase = "1.000";
    let unitLabel = product.baseUnit;

    if (input.productUnitId) {
      const selectedUnit = product.units.find(
        (u) => u.id === input.productUnitId,
      );
      if (!selectedUnit) {
        throw new AppError("Satuan produk tidak valid untuk barang ini.", 400);
      }
      factorToBase = selectedUnit.factorToBase;
      unitLabel = selectedUnit.unitName;
    }

    const absBaseQty = convertToBaseQty(inputQty.toString(), factorToBase);

    return inventoryRepository.transferStockAtomic({
      tenantId: auth.tenant.id,
      sourceStoreId: auth.store.id,
      targetStoreId: input.targetStoreId,
      stockPolicy: auth.tenant.stockPolicy,
      productId: product.id,
      qtyBase: absBaseQty.toFixed(3),
      unitLabel,
      inputQty: inputQty.toString(),
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      notes: input.notes ?? null,
      ipAddress,
    });
  },

  async listStoreMovements(
    auth: VerifiedAuthContext,
    params?: { productId?: string; limit?: number },
  ) {
    return inventoryRepository.listMovements({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      productId: params?.productId,
      limit: params?.limit,
    });
  },
};
