import { z } from "zod";
import { PAYMENT_METHODS } from "@/types/enums";

const positiveDecimalString = z
  .string()
  .trim()
  .refine((val) => val !== "" && !Number.isNaN(Number(val)) && Number(val) > 0, {
    message: "Nilai harus berupa angka lebih dari 0.",
  });

const nonNegativeDecimalString = z
  .string()
  .trim()
  .refine(
    (val) => val !== "" && !Number.isNaN(Number(val)) && Number(val) >= 0,
    {
      message: "Nilai harus berupa angka 0 atau lebih.",
    },
  );

export const createSaleItemSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  productUnitId: z.string().uuid("ID satuan produk tidak valid."),
  qty: positiveDecimalString,
  discountAmount: nonNegativeDecimalString.optional().default("0"),
});

export const createSalePaymentSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS),
  amount: positiveDecimalString,
  referenceNo: z.string().trim().max(100).nullable().optional(),
});

export const createSaleSchema = z.object({
  operationId: z.string().uuid("Operation ID harus berformat UUID.").optional(),
  customerId: z.string().uuid("ID pelanggan tidak valid.").nullable().optional(),
  items: z
    .array(createSaleItemSchema)
    .min(1, "Minimal harus ada 1 barang dalam keranjang."),
  discountTotal: nonNegativeDecimalString.optional().default("0"),
  taxTotal: nonNegativeDecimalString.optional().default("0"),
  payments: z
    .array(createSalePaymentSchema)
    .min(1, "Minimal harus ada 1 metode pembayaran."),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const voidSaleSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan minimal 3 karakter.")
    .max(300, "Alasan pembatalan maksimal 300 karakter."),
});

export const returnSaleItemSchema = z.object({
  saleItemId: z.string().uuid("ID baris transaksi tidak valid."),
  qty: positiveDecimalString,
});

export const returnSaleSchema = z.object({
  items: z
    .array(returnSaleItemSchema)
    .min(1, "Minimal pilih 1 item untuk diretur."),
  refundMethod: z.enum(PAYMENT_METHODS).default("CASH"),
  reason: z
    .string()
    .trim()
    .min(3, "Alasan retur minimal 3 karakter.")
    .max(300, "Alasan retur maksimal 300 karakter."),
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type VoidSaleInput = z.infer<typeof voidSaleSchema>;
export type ReturnSaleInput = z.infer<typeof returnSaleSchema>;
