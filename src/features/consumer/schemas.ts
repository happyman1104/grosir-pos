import { z } from "zod";
import { normalizeWhatsappNumber } from "@/features/o2o/calculations";
import {
  optionalLatitudeSchema,
  optionalLongitudeSchema,
} from "@/features/o2o/schemas";

const phoneInputSchema = z
  .string()
  .trim()
  .min(8, "Nomor WhatsApp minimal 8 digit.")
  .max(30, "Nomor WhatsApp maksimal 30 karakter.")
  .refine((val) => normalizeWhatsappNumber(val) !== null, {
    message: "Format nomor WhatsApp tidak valid.",
  });

export const consumerRegisterSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap / nama warung minimal 2 karakter.")
    .max(150, "Nama lengkap maksimal 150 karakter."),
  phone: phoneInputSchema,
  email: z
    .string()
    .trim()
    .max(150, "Email maksimal 150 karakter.")
    .refine(
      (val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      { message: "Format email tidak valid." },
    )
    .optional()
    .or(z.literal("")),
  password: z
    .string()
    .min(6, "Kata sandi minimal 6 karakter.")
    .max(100, "Kata sandi maksimal 100 karakter."),
  initialAddress: z
    .object({
      label: z
        .string()
        .trim()
        .min(2, "Label alamat minimal 2 karakter.")
        .max(50, "Label alamat maksimal 50 karakter."),
      fullAddress: z
        .string()
        .trim()
        .min(6, "Alamat lengkap minimal 6 karakter.")
        .max(600, "Alamat lengkap maksimal 600 karakter."),
      notes: z
        .string()
        .trim()
        .max(300, "Patokan maksimal 300 karakter.")
        .optional()
        .or(z.literal("")),
    })
    .optional(),
});

export const consumerLoginSchema = z.object({
  phone: phoneInputSchema,
  password: z
    .string()
    .min(1, "Kata sandi wajib diisi.")
    .max(100, "Kata sandi maksimal 100 karakter."),
});

export const updateConsumerProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(150, "Nama lengkap maksimal 150 karakter."),
  email: z
    .string()
    .trim()
    .max(150, "Email maksimal 150 karakter.")
    .refine(
      (val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      { message: "Format email tidak valid." },
    )
    .nullable()
    .optional(),
});

export const saveConsumerAddressSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(2, "Label alamat minimal 2 karakter.")
      .max(50, "Label alamat maksimal 50 karakter."),
    recipientName: z
      .string()
      .trim()
      .min(2, "Nama penerima minimal 2 karakter.")
      .max(150, "Nama penerima maksimal 150 karakter."),
    recipientPhone: phoneInputSchema,
    fullAddress: z
      .string()
      .trim()
      .min(6, "Alamat lengkap minimal 6 karakter.")
      .max(600, "Alamat lengkap maksimal 600 karakter."),
    latitude: optionalLatitudeSchema,
    longitude: optionalLongitudeSchema,
    notes: z
      .string()
      .trim()
      .max(300, "Catatan/patokan maksimal 300 karakter.")
      .nullable()
      .optional(),
    isDefault: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined && data.latitude !== null;
    const hasLng = data.longitude !== undefined && data.longitude !== null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["latitude"],
        message: "Koordinat latitude dan longitude alamat harus diisi berpasangan.",
      });
    }
  });

export const consumerChangePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Kata sandi saat ini wajib diisi.")
      .max(100, "Kata sandi maksimal 100 karakter."),
    newPassword: z
      .string()
      .min(6, "Kata sandi baru minimal 6 karakter.")
      .max(100, "Kata sandi baru maksimal 100 karakter."),
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    path: ["newPassword"],
    message: "Kata sandi baru harus berbeda dari kata sandi saat ini.",
  });

export const consumerCancelOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(300, "Alasan pembatalan maksimal 300 karakter.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : "Dibatalkan oleh pembeli")),
});

export const listConsumerOrdersQuerySchema = z.object({
  status: z.enum(["ACTIVE", "COMPLETED", "CANCELLED", "ALL"]).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(60).optional(),
  offset: z.coerce.number().int().min(0).max(5000).optional(),
});

/**
 * Menghasilkan varian nomor WA Indonesia (628..., 08..., +628...) agar riwayat pesanan tamu
 * sebelum pelanggan mendaftar akun tetap ikut terhubung.
 */
export function buildIndonesianPhoneVariants(normalizedPhone: string): string[] {
  const variants = new Set<string>([normalizedPhone]);
  if (normalizedPhone.startsWith("62") && normalizedPhone.length > 4) {
    variants.add(`0${normalizedPhone.slice(2)}`);
    variants.add(`+${normalizedPhone}`);
  }
  return Array.from(variants);
}

export type ConsumerRegisterInput = z.infer<typeof consumerRegisterSchema>;
export type ConsumerLoginInput = z.infer<typeof consumerLoginSchema>;
export type ConsumerChangePasswordInput = z.infer<
  typeof consumerChangePasswordSchema
>;
export type ConsumerCancelOrderInput = z.infer<
  typeof consumerCancelOrderSchema
>;
export type ListConsumerOrdersQueryInput = z.infer<
  typeof listConsumerOrdersQuerySchema
>;
export type UpdateConsumerProfileInput = z.infer<
  typeof updateConsumerProfileSchema
>;
export type SaveConsumerAddressInput = z.infer<
  typeof saveConsumerAddressSchema
>;
