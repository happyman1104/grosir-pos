import Decimal from "decimal.js";
import { z } from "zod";

const positiveDecimalString = (fieldName: string) =>
  z
    .string()
    .trim()
    .refine(
      (val) => {
        try {
          const d = new Decimal(val);
          return d.isFinite() && d.gt(0);
        } catch {
          return false;
        }
      },
      { message: `${fieldName} harus berupa angka lebih besar dari 0.` },
    );

const nonNegativeDecimalString = (fieldName: string) =>
  z
    .string()
    .trim()
    .refine(
      (val) => {
        try {
          const d = new Decimal(val);
          return d.isFinite() && d.gte(0);
        } catch {
          return false;
        }
      },
      { message: `${fieldName} harus berupa angka 0 atau lebih.` },
    );

// ============================================================================
// TRANSFER STOK 2 TAHAP (IN_TRANSIT)
// ============================================================================

export const createStockTransferSchema = z.object({
  targetStoreId: z.string().uuid("Cabang tujuan tidak valid."),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid("Produk tidak valid."),
        productUnitId: z.string().uuid().optional().nullable(),
        qty: positiveDecimalString("Kuantitas kirim"),
      }),
    )
    .min(1, "Minimal 1 produk harus dikirim.")
    .max(100, "Maksimal 100 item per dokumen transfer."),
});

export type CreateStockTransferInput = z.infer<typeof createStockTransferSchema>;

export const receiveStockTransferSchema = z.object({
  notes: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(
      z.object({
        transferItemId: z.string().uuid("Item transfer tidak valid."),
        receivedQty: nonNegativeDecimalString("Kuantitas diterima"),
        discrepancyNotes: z.string().trim().max(300).optional().nullable(),
      }),
    )
    .min(1, "Minimal 1 item konfirmasi penerimaan wajib diisi."),
});

export type ReceiveStockTransferInput = z.infer<typeof receiveStockTransferSchema>;

export const cancelStockTransferSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan minimal 3 karakter.")
    .max(300, "Alasan pembatalan maksimal 300 karakter."),
});

export type CancelStockTransferInput = z.infer<typeof cancelStockTransferSchema>;

// ============================================================================
// PEMASOK (SUPPLIER)
// ============================================================================

export const saveSupplierSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode pemasok minimal 2 karakter.")
    .max(40, "Kode pemasok maksimal 40 karakter.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Kode pemasok hanya boleh berisi huruf, angka, tanda hubung, atau garis bawah.",
    )
    .optional(),
  name: z
    .string()
    .trim()
    .min(2, "Nama pemasok minimal 2 karakter.")
    .max(150, "Nama pemasok maksimal 150 karakter."),
  contactName: z.string().trim().max(150).optional().nullable(),
  phoneWhatsapp: z.string().trim().max(30).optional().nullable(),
  email: z
    .string()
    .trim()
    .email("Format email tidak valid.")
    .max(150)
    .optional()
    .nullable()
    .or(z.literal("")),
  address: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

export type SaveSupplierInput = z.infer<typeof saveSupplierSchema>;

// ============================================================================
// PURCHASE ORDER (PO)
// ============================================================================

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid("Pemasok tidak valid."),
  submitImmediately: z.boolean().optional().default(true),
  discountTotal: nonNegativeDecimalString("Diskon PO").optional().default("0"),
  taxTotal: nonNegativeDecimalString("Pajak PO").optional().default("0"),
  notes: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid("Produk tidak valid."),
        productUnitId: z.string().uuid().optional().nullable(),
        orderedQty: positiveDecimalString("Kuantitas pesan"),
        unitCost: nonNegativeDecimalString("Harga beli satuan"),
      }),
    )
    .min(1, "Minimal 1 produk wajib dimasukkan dalam PO.")
    .max(100, "Maksimal 100 item per dokumen PO."),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const receivePurchaseOrderSchema = z.object({
  notes: z.string().trim().max(500).optional().nullable(),
  updateProductCost: z.boolean().optional().default(true),
  items: z
    .array(
      z.object({
        poItemId: z.string().uuid("Item PO tidak valid."),
        receiveQty: nonNegativeDecimalString("Kuantitas diterima"),
      }),
    )
    .min(1, "Minimal 1 item penerimaan wajib diisi."),
});

export type ReceivePurchaseOrderInput = z.infer<typeof receivePurchaseOrderSchema>;

export const cancelPurchaseOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan PO minimal 3 karakter.")
    .max(300, "Alasan pembatalan PO maksimal 300 karakter."),
});

export type CancelPurchaseOrderInput = z.infer<typeof cancelPurchaseOrderSchema>;
