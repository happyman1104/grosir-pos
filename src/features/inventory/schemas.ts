import { z } from "zod";

const decimalStringSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Number(val)) && Number(val) >= 0, {
    message: "Angka harus bernilai 0 atau positif.",
  });

const positiveDecimalStringSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Number(val)) && Number(val) > 0, {
    message: "Angka harus lebih besar dari 0.",
  });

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
  sku: z.string().min(2, "SKU minimal 2 karakter.").max(64),
  barcode: z.string().max(64).nullable().optional(),
  name: z.string().min(2, "Nama produk minimal 2 karakter.").max(200),
  category: z.string().max(100).optional(),
  description: z.string().nullable().optional(),
  imageUrl: safeImageUrlSchema.nullable().optional(),
  isOnlineVisible: z.boolean().default(true),
  baseUnit: z.string().min(1, "Satuan dasar wajib diisi.").max(32),
  isWeighable: z.boolean().default(false),
  costPrice: decimalStringSchema.default("0"),
  baseSellPrice: decimalStringSchema,
  minStockAlert: decimalStringSchema.default("0"),
  initialStockQty: decimalStringSchema.optional(),
  isActive: z.boolean().optional(),
  units: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        unitName: z.string().min(1, "Nama satuan wajib diisi.").max(50),
        barcode: z.string().max(64).nullable().optional(),
        factorToBase: positiveDecimalStringSchema,
        sellPrice: decimalStringSchema,
        isBaseUnit: z.boolean().default(false),
        isDefaultSaleUnit: z.boolean().default(false),
      }),
    )
    .default([]),
  priceTiers: z
    .array(
      z.object({
        unitName: z.string().min(1),
        minQty: positiveDecimalStringSchema,
        maxQty: positiveDecimalStringSchema.nullable().optional(),
        price: decimalStringSchema,
        tierLabel: z.string().max(80).nullable().optional(),
        storeSpecific: z.boolean().optional(),
      }),
    )
    .default([]),
});

export const transferStockSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  productUnitId: z.string().uuid("ID satuan produk tidak valid.").nullable().optional(),
  targetStoreId: z.string().uuid("ID cabang tujuan tidak valid."),
  qty: positiveDecimalStringSchema,
  notes: z.string().trim().max(500).nullable().optional(),
});

export type TransferStockInput = z.infer<typeof transferStockSchema>;
