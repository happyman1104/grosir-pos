import { z } from "zod";
import {
  isValidDecimalString,
  nonNegativeMoneyString,
  nonNegativeQtyString,
  positiveQtyString,
} from "@/lib/decimal-schema";

export const MANUAL_ADJUSTMENT_MOVEMENT_TYPES = [
  "OPENING_STOCK",
  "PURCHASE_IN",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "DAMAGE",
  "PURCHASE_RETURN",
] as const;

export type ManualAdjustmentMovementType =
  (typeof MANUAL_ADJUSTMENT_MOVEMENT_TYPES)[number];

const safeImageUrlSchema = z
  .string()
  .trim()
  .max(500, "URL foto produk maksimal 500 karakter.")
  .refine(
    (val) =>
      val === "" ||
      val.startsWith("/api/uploads/products/") ||
      val.startsWith("/images/") ||
      /^https?:\/\/[^\s]+$/i.test(val),
    {
      message:
        "URL foto harus diawali http://, https://, atau berasal dari unggahan GrosirPOS.",
    },
  );

export const saveProductSchema = z.object({
  sku: z.string().trim().min(2, "SKU minimal 2 karakter.").max(64),
  barcode: z.string().trim().max(64).nullable().optional(),
  name: z.string().trim().min(2, "Nama produk minimal 2 karakter.").max(200),
  category: z.string().trim().max(100).optional(),
  description: z.string().nullable().optional(),
  imageUrl: safeImageUrlSchema.nullable().optional(),
  isOnlineVisible: z.boolean().default(true),
  baseUnit: z.string().trim().min(1, "Satuan dasar wajib diisi.").max(32),
  isWeighable: z.boolean().default(false),
  costPrice: nonNegativeMoneyString().default("0"),
  baseSellPrice: nonNegativeMoneyString(),
  minStockAlert: nonNegativeQtyString().default("0"),
  initialStockQty: nonNegativeQtyString().optional(),
  isActive: z.boolean().optional(),
  expectedVersion: z.number().int().positive().optional(),
  units: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        unitName: z.string().trim().min(1, "Nama satuan wajib diisi.").max(50),
        barcode: z.string().trim().max(64).nullable().optional(),
        factorToBase: positiveQtyString(),
        sellPrice: nonNegativeMoneyString(),
        isBaseUnit: z.boolean().default(false),
        isDefaultSaleUnit: z.boolean().default(false),
      }),
    )
    .default([]),
  priceTiers: z
    .array(
      z.object({
        unitName: z.string().trim().min(1, "Nama satuan tier wajib diisi.").max(50),
        minQty: positiveQtyString(),
        maxQty: positiveQtyString().nullable().optional(),
        price: nonNegativeMoneyString(),
        tierLabel: z.string().trim().max(80).nullable().optional(),
        storeSpecific: z.boolean().optional(),
      }),
    )
    .default([]),
});

export const adjustStockSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  productUnitId: z.string().uuid().nullable().optional(),
  movementType: z.enum(MANUAL_ADJUSTMENT_MOVEMENT_TYPES),
  qty: positiveQtyString(),
  unitCost: z
    .string()
    .trim()
    .refine(
      (val) =>
        val === "" ||
        isValidDecimalString(val, { allowZero: true, maxDecimals: 2 }),
      {
        message:
          "Harga modal harus berupa angka 0 atau lebih (maksimal 2 angka desimal).",
      },
    )
    .nullable()
    .optional(),
  updateProductCost: z.boolean().optional().default(true),
  notes: z.string().max(500).nullable().optional(),
});

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export const transferStockSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  productUnitId: z.string().uuid("ID satuan produk tidak valid.").nullable().optional(),
  targetStoreId: z.string().uuid("ID cabang tujuan tidak valid."),
  qty: positiveQtyString(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export type TransferStockInput = z.infer<typeof transferStockSchema>;

export const setProductStatusSchema = z.object({
  isActive: z.boolean(),
});

export const opnameItemInputSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  countedQtyBase: nonNegativeQtyString(),
  notes: z.string().trim().max(255).nullable().optional(),
});

export const createOpnameSchema = z.object({
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(opnameItemInputSchema)
    .min(1, "Minimal 1 produk harus dimasukkan ke sesi Stock Opname.")
    .max(1000, "Maksimal 1.000 produk per sesi Stock Opname."),
});

export const updateOpnameSchema = z.object({
  notes: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(opnameItemInputSchema)
    .min(1, "Minimal 1 produk harus dimasukkan ke sesi Stock Opname.")
    .max(1000, "Maksimal 1.000 produk per sesi Stock Opname."),
});

export type CreateOpnameInput = z.infer<typeof createOpnameSchema>;
export type UpdateOpnameInput = z.infer<typeof updateOpnameSchema>;

export function parseMovementsLimit(raw: string | null): number {
  if (raw === null || raw.trim() === "") return 50;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error("Parameter limit harus berupa bilangan bulat positif.");
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error("Parameter limit harus berupa bilangan bulat minimal 1.");
  }
  return Math.min(parsed, 200);
}
