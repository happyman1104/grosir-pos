import { z } from "zod";
import {
  optionalLatitudeSchema,
  optionalLongitudeSchema,
  optionalMaxRadiusKmSchema,
} from "@/features/o2o/schemas";
import { BUSINESS_TYPES, STOCK_POLICIES, TENANT_ROLES } from "@/types/enums";

const percentageSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine(
    (val) =>
      /^\d+(\.\d{1,2})?$/.test(val) &&
      Number.isFinite(Number(val)) &&
      Number(val) >= 0 &&
      Number(val) <= 100,
    { message: "Persentase harus bernilai antara 0 sampai 100." },
  );

const optionalSupervisorPinSchema = z
  .union([
    z.string().trim().regex(/^\d{6}$/, "PIN Supervisor harus 6 digit angka."),
    z.literal(""),
    z.null(),
  ])
  .optional();

export const updateTenantSettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama toko minimal 2 karakter.")
    .max(150, "Nama toko maksimal 150 karakter."),
  businessType: z.enum(BUSINESS_TYPES),
  stockPolicy: z.enum(STOCK_POLICIES),
  tagline: z
    .string()
    .trim()
    .max(150, "Tagline maksimal 150 karakter.")
    .nullable()
    .optional(),
  ownerName: z
    .string()
    .trim()
    .max(150, "Nama pemilik / penanggung jawab maksimal 150 karakter.")
    .nullable()
    .optional(),
  taxId: z
    .string()
    .trim()
    .max(50, "NPWP / NIB maksimal 50 karakter.")
    .nullable()
    .optional(),
  email: z
    .string()
    .trim()
    .max(150, "Email toko maksimal 150 karakter.")
    .refine(
      (val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      { message: "Format email resmi toko tidak valid." },
    )
    .nullable()
    .optional(),
  phone: z
    .string()
    .trim()
    .max(30, "Nomor telepon maksimal 30 karakter.")
    .nullable()
    .optional(),
  city: z
    .string()
    .trim()
    .max(100, "Kota / kabupaten maksimal 100 karakter.")
    .nullable()
    .optional(),
  address: z
    .string()
    .trim()
    .max(500, "Alamat maksimal 500 karakter.")
    .nullable()
    .optional(),
  operatingHours: z
    .string()
    .trim()
    .max(120, "Jam operasional maksimal 120 karakter.")
    .nullable()
    .optional(),
  receiptFooter: z
    .string()
    .trim()
    .max(255, "Pesan bawah struk maksimal 255 karakter.")
    .nullable()
    .optional(),
  showStoreContactOnReceipt: z.boolean().optional(),
  taxEnabled: z.boolean().optional(),
  taxRatePct: percentageSchema.optional(),
  cashierMaxDiscountPct: percentageSchema.optional(),
});

export const createStoreSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode cabang minimal 2 karakter.")
    .max(32, "Kode cabang maksimal 32 karakter.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Kode cabang hanya boleh berisi huruf, angka, tanda hubung (-), atau garis bawah (_).",
    ),
  name: z
    .string()
    .trim()
    .min(2, "Nama cabang minimal 2 karakter.")
    .max(150, "Nama cabang maksimal 150 karakter."),
  phone: z
    .string()
    .trim()
    .max(30, "Nomor telepon maksimal 30 karakter.")
    .nullable()
    .optional(),
  address: z
    .string()
    .trim()
    .max(500, "Alamat maksimal 500 karakter.")
    .nullable()
    .optional(),
  latitude: optionalLatitudeSchema,
  longitude: optionalLongitudeSchema,
});

const nonNegativeDecimalMoneySchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
    message: "Nominal harus angka >= 0 (maks. 2 angka desimal).",
  });

export const updateStoreSchema = createStoreSchema
  .extend({
    isMain: z.boolean().optional(),
    isActive: z.boolean().optional(),
    isOnlineEnabled: z.boolean().optional(),
    onlineDeliveryEnabled: z.boolean().optional(),
    onlinePickupEnabled: z.boolean().optional(),
    deliveryFee: nonNegativeDecimalMoneySchema.optional(),
    deliveryFeePerKm: nonNegativeDecimalMoneySchema.optional(),
    maxDeliveryRadiusKm: optionalMaxRadiusKmSchema,
    minOrderAmount: nonNegativeDecimalMoneySchema.optional(),
    freeDeliveryMinAmount: z
      .union([nonNegativeDecimalMoneySchema, z.literal(""), z.null()])
      .optional(),
    onlineWhatsapp: z
      .string()
      .trim()
      .max(30, "Nomor WhatsApp pesanan maksimal 30 karakter.")
      .nullable()
      .optional(),
    onlinePaymentNotes: z
      .string()
      .trim()
      .max(600, "Catatan pembayaran online maksimal 600 karakter.")
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.isOnlineEnabled &&
      data.onlineDeliveryEnabled === false &&
      data.onlinePickupEnabled === false
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["onlineDeliveryEnabled"],
        message:
          "Aktifkan minimal satu layanan (Antar Kurir atau Ambil di Toko) saat etalase online aktif.",
      });
    }
    const hasLat = data.latitude !== undefined && data.latitude !== null;
    const hasLng = data.longitude !== undefined && data.longitude !== null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["latitude"],
        message: "Koordinat latitude dan longitude cabang harus diisi berpasangan.",
      });
    }
  });

export const createStaffSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(150, "Nama lengkap maksimal 150 karakter."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Format email tidak valid.")
    .max(150, "Email maksimal 150 karakter."),
  phone: z
    .string()
    .trim()
    .max(30, "Nomor telepon maksimal 30 karakter.")
    .nullable()
    .optional(),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(100, "Kata sandi maksimal 100 karakter."),
  role: z.enum(TENANT_ROLES),
  defaultStoreId: z
    .string()
    .uuid("Outlet penugasan tidak valid.")
    .nullable()
    .optional(),
  supervisorPin: optionalSupervisorPinSchema,
});

export const updateStaffSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(150, "Nama lengkap maksimal 150 karakter."),
  phone: z
    .string()
    .trim()
    .max(30, "Nomor telepon maksimal 30 karakter.")
    .nullable()
    .optional(),
  role: z.enum(TENANT_ROLES),
  defaultStoreId: z
    .string()
    .uuid("Outlet penugasan tidak valid.")
    .nullable()
    .optional(),
  isActive: z.boolean(),
  newPassword: z
    .string()
    .max(100, "Kata sandi baru maksimal 100 karakter.")
    .refine((val) => val === "" || val.length >= 8, {
      message: "Kata sandi baru minimal 8 karakter.",
    })
    .optional(),
  supervisorPin: optionalSupervisorPinSchema,
  clearSupervisorPin: z.boolean().optional(),
});

export type UpdateTenantSettingsInput = z.infer<
  typeof updateTenantSettingsSchema
>;
export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
