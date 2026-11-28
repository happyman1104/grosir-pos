import { z } from "zod";

export const createCustomerSchema = z.object({
  code: z
    .string()
    .trim()
    .max(50, "Kode pelanggan maksimal 50 karakter.")
    .regex(
      /^[A-Za-z0-9_-]*$/,
      "Kode pelanggan hanya boleh berisi huruf, angka, tanda hubung (-), atau garis bawah (_).",
    )
    .optional(),
  name: z
    .string()
    .trim()
    .min(2, "Nama pelanggan minimal 2 karakter.")
    .max(150, "Nama pelanggan maksimal 150 karakter."),
  phoneWhatsapp: z
    .string()
    .trim()
    .max(30, "Nomor WhatsApp maksimal 30 karakter.")
    .nullable()
    .optional(),
  address: z
    .string()
    .trim()
    .max(500, "Alamat maksimal 500 karakter.")
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
});

export const updateCustomerSchema = createCustomerSchema.extend({
  code: z
    .string()
    .trim()
    .min(2, "Kode pelanggan minimal 2 karakter.")
    .max(50, "Kode pelanggan maksimal 50 karakter.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Kode pelanggan hanya boleh berisi huruf, angka, tanda hubung (-), atau garis bawah (_).",
    ),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
