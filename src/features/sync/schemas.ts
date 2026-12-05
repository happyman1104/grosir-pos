import { z } from "zod";
import { createSaleSchema } from "@/features/pos/schemas";
import { decimalString } from "@/lib/decimal-schema";

const MAX_BIGINT_CURSOR = BigInt("9223372036854775807");
const OFFLINE_MAX_PAST_MS = 7 * 24 * 60 * 60 * 1000;
const OFFLINE_MAX_FUTURE_MS = 5 * 60 * 1000;

/**
 * Pure helper untuk menentukan waktu transaksi (soldAt) dari sinkronisasi offline.
 * Menerima clientCreatedAt hanya jika valid dan berada dalam rentang [now - 7 hari, now + 5 menit],
 * selain itu fallback ke waktu server (now).
 */
export function resolveOfflineSoldAt(
  clientCreatedAt: string | null | undefined,
  now: Date,
): Date {
  if (!clientCreatedAt || typeof clientCreatedAt !== "string") {
    return now;
  }
  const trimmed = clientCreatedAt.trim();
  if (!trimmed) {
    return now;
  }
  const parsed = new Date(trimmed);
  const parsedMs = parsed.getTime();
  if (Number.isNaN(parsedMs)) {
    return now;
  }
  const nowMs = now.getTime();
  if (
    parsedMs < nowMs - OFFLINE_MAX_PAST_MS ||
    parsedMs > nowMs + OFFLINE_MAX_FUTURE_MS
  ) {
    return now;
  }
  return parsed;
}

export const syncPullQuerySchema = z.object({
  cursor: z
    .string()
    .trim()
    .regex(
      /^\d{1,19}$/,
      "Cursor harus berupa angka non-negatif (maksimal 19 digit).",
    )
    .refine(
      (val) => /^\d{1,19}$/.test(val) && BigInt(val) <= MAX_BIGINT_CURSOR,
      {
        message: "Cursor melebihi batas maksimum.",
      },
    )
    .optional()
    .default("0"),
  limit: z.coerce.number().int().min(10).max(500).default(250),
});

const clientItemPriceSnapshotSchema = z.object({
  productId: z.string().uuid(),
  productUnitId: z.string().uuid(),
  unitPrice: decimalString({
    allowZero: true,
    maxDecimals: 2,
    message: "Harga snapshot tidak valid.",
  }),
});

export const syncPushOperationSchema = z.object({
  operationId: z.string().uuid("operationId harus berformat UUID."),
  operationType: z.literal("SALE_CREATE"),
  clientCreatedAt: z.string().datetime().optional(),
  clientExpectedGrandTotal: decimalString({
    allowZero: true,
    maxDecimals: 2,
    message: "Total transaksi offline tidak valid.",
  }).optional(),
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
