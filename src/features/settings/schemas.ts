import { z } from "zod";
import { BUSINESS_TYPES, STOCK_POLICIES, TENANT_ROLES } from "@/types/enums";

export const updateTenantSettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama toko minimal 2 karakter.")
    .max(150, "Nama toko maksimal 150 karakter."),
  businessType: z.enum(BUSINESS_TYPES),
  stockPolicy: z.enum(STOCK_POLICIES),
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
  receiptFooter: z
    .string()
    .trim()
    .max(255, "Pesan bawah struk maksimal 255 karakter.")
    .nullable()
    .optional(),
  showStoreContactOnReceipt: z.boolean().optional(),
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
});

export const updateStoreSchema = createStoreSchema.extend({
  isMain: z.boolean().optional(),
  isActive: z.boolean().optional(),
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
});

export type UpdateTenantSettingsInput = z.infer<
  typeof updateTenantSettingsSchema
>;
export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
