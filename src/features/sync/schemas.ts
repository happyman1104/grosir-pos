import { z } from "zod";
import { createSaleSchema } from "@/features/pos/schemas";

export const syncPullQuerySchema = z.object({
  cursor: z
    .string()
    .trim()
    .regex(/^\d+$/, "Cursor harus berupa angka non-negatif.")
    .optional()
    .default("0"),
  limit: z.coerce.number().int().min(10).max(500).default(250),
});

const clientItemPriceSnapshotSchema = z.object({
  productId: z.string().uuid(),
  productUnitId: z.string().uuid(),
  unitPrice: z
    .string()
    .trim()
    .refine((v) => v !== "" && !Number.isNaN(Number(v)) && Number(v) >= 0, {
      message: "Harga snapshot tidak valid.",
    }),
});

export const syncPushOperationSchema = z.object({
  operationId: z.string().uuid("operationId harus berformat UUID."),
  operationType: z.literal("SALE_CREATE"),
  clientCreatedAt: z.string().datetime().optional(),
  clientExpectedGrandTotal: z
    .string()
    .trim()
    .refine((v) => v !== "" && !Number.isNaN(Number(v)) && Number(v) >= 0, {
      message: "Total transaksi offline tidak valid.",
    })
    .optional(),
  clientItemPrices: z.array(clientItemPriceSnapshotSchema).optional(),
  resolvePriceDrift: z
    .enum(["NONE", "ADJUST_DISCOUNT"])
    .optional()
    .default("NONE"),
  payload: createSaleSchema,
});

export const syncPushBodySchema = z.object({
  operations: z
    .array(syncPushOperationSchema)
    .min(1, "Minimal 1 operasi sinkronisasi diperlukan.")
    .max(50, "Maksimal 50 operasi per batch sinkronisasi."),
});

export type SyncPullQueryInput = z.infer<typeof syncPullQuerySchema>;
export type SyncPushOperationInput = z.infer<typeof syncPushOperationSchema>;
export type SyncPushBodyInput = z.infer<typeof syncPushBodySchema>;
