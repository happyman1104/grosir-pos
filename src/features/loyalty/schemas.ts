import Decimal from "decimal.js";
import { z } from "zod";
import { PROMO_DISCOUNT_TYPES } from "@/types/enums";

const nonNegativeDecimalString = (label: string) =>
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
      { message: `${label} harus berupa angka 0 atau lebih.` },
    );

export const savePromoVoucherSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, "Kode voucher minimal 3 karakter.")
      .max(40, "Kode voucher maksimal 40 karakter.")
      .regex(
        /^[A-Za-z0-9_-]+$/,
        "Kode voucher hanya boleh berisi huruf, angka, tanda hubung, atau garis bawah.",
      ),
    title: z
      .string()
      .trim()
      .min(3, "Judul promo minimal 3 karakter.")
      .max(150, "Judul promo maksimal 150 karakter."),
    description: z.string().trim().max(300).optional().nullable(),
    discountType: z.enum(PROMO_DISCOUNT_TYPES),
    discountValue: nonNegativeDecimalString("Nilai diskon"),
    maxDiscountAmount: nonNegativeDecimalString("Maksimal potongan")
      .optional()
      .nullable()
      .or(z.literal("")),
    minOrderAmount: nonNegativeDecimalString("Minimal belanja")
      .optional()
      .default("0"),
    usageLimit: z
      .union([z.coerce.number().int().min(1), z.null(), z.literal("")])
      .optional(),
    startsAt: z.string().trim().optional().nullable(),
    endsAt: z.string().trim().optional().nullable(),
    isPublic: z.boolean().optional().default(true),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((val, ctx) => {
    const numVal = new Decimal(val.discountValue);
    if (val.discountType === "PERCENT" && (numVal.lte(0) || numVal.gt(100))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Diskon persentase harus antara 0.01% hingga 100%.",
      });
    }
    if (val.discountType === "FIXED" && numVal.lte(0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Diskon nominal harus lebih besar dari 0.",
      });
    }
    if (val.startsAt && val.endsAt) {
      const s = new Date(val.startsAt);
      const e = new Date(val.endsAt);
      if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && s > e) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["endsAt"],
          message: "Tanggal berakhir tidak boleh lebih awal dari tanggal mulai.",
        });
      }
    }
  });

export type SavePromoVoucherInput = z.infer<typeof savePromoVoucherSchema>;

export const validateVoucherSchema = z.object({
  code: z.string().trim().min(1, "Kode voucher wajib diisi.").max(40),
  subtotal: nonNegativeDecimalString("Subtotal"),
  deliveryFee: nonNegativeDecimalString("Ongkos kirim").optional().default("0"),
  fulfillmentType: z.enum(["DELIVERY", "PICKUP"]).default("DELIVERY"),
});

export type ValidateVoucherInput = z.infer<typeof validateVoucherSchema>;

export const updateLoyaltySettingsSchema = z.object({
  loyaltyEnabled: z.boolean(),
  loyaltyEarnRateAmount: z
    .string()
    .trim()
    .refine(
      (val) => {
        try {
          const d = new Decimal(val);
          return d.isFinite() && d.gte(100);
        } catch {
          return false;
        }
      },
      { message: "Nominal kelipatan perolehan poin minimal Rp 100." },
    ),
  loyaltyPointValue: z
    .string()
    .trim()
    .refine(
      (val) => {
        try {
          const d = new Decimal(val);
          return d.isFinite() && d.gte(1);
        } catch {
          return false;
        }
      },
      { message: "Nilai tukar 1 poin minimal Rp 1." },
    ),
});

export type UpdateLoyaltySettingsInput = z.infer<
  typeof updateLoyaltySettingsSchema
>;

export const toggleFavoriteSchema = z.object({
  tenantSlug: z.string().trim().min(1, "Slug toko tidak valid."),
  productId: z.string().uuid("Produk tidak valid."),
});
