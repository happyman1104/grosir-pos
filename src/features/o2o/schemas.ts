import Decimal from "decimal.js";
import { z } from "zod";
import { normalizeWhatsappNumber } from "@/features/o2o/calculations";
import {
  DIGITAL_PAYMENT_CHANNELS,
  FULFILLMENT_TYPES,
  ONLINE_ORDER_STATUSES,
  ONLINE_PAYMENT_STATUSES,
  PAYMENT_METHODS,
} from "@/types/enums";

const decimalStringSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine(
    (val) => {
      if (!/^\d+(\.\d{1,3})?$/.test(val)) return false;
      const dec = new Decimal(val);
      return dec.gt(0) && dec.lte(100000);
    },
    {
      message:
        "Jumlah barang harus angka positif maks. 100.000 (maks. 3 angka desimal).",
    },
  );

const nonNegativeMoneySchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
    message: "Nominal harus angka >= 0 (maks. 2 angka desimal).",
  });

export const optionalLatitudeSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const str = String(val).trim();
    if (str === "") return null;
    return Number(str);
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      (Number.isFinite(val) && val >= -90 && val <= 90),
    { message: "Latitude harus bernilai antara -90 sampai 90." },
  );

export const optionalLongitudeSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const str = String(val).trim();
    if (str === "") return null;
    return Number(str);
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      (Number.isFinite(val) && val >= -180 && val <= 180),
    { message: "Longitude harus bernilai antara -180 sampai 180." },
  );

export const optionalMaxRadiusKmSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const str = String(val).trim();
    if (str === "") return null;
    return str;
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      (/^\d+(\.\d{1,2})?$/.test(val) && Number(val) > 0 && Number(val) <= 500),
    { message: "Radius maksimal antar harus angka > 0 hingga 500 km." },
  );

export const publicCheckoutItemSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  productUnitId: z.string().uuid("ID satuan produk tidak valid."),
  qty: decimalStringSchema,
});

export const publicCheckoutSchema = z
  .object({
    storeId: z.string().uuid("Cabang tujuan wajib dipilih."),
    fulfillmentType: z.enum(FULFILLMENT_TYPES),
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentChannel: z.enum(DIGITAL_PAYMENT_CHANNELS).optional().nullable(),
    customerName: z
      .string()
      .trim()
      .min(2, "Nama pemesan minimal 2 karakter.")
      .max(150, "Nama pemesan maksimal 150 karakter."),
    customerPhone: z
      .string()
      .trim()
      .min(8, "Nomor WhatsApp minimal 8 digit.")
      .max(30, "Nomor WhatsApp maksimal 30 karakter.")
      .refine((v) => normalizeWhatsappNumber(v) !== null, {
        message: "Format nomor WhatsApp tidak valid (gunakan nomor seluler aktif, misal 0812...).",
      }),
    deliveryAddress: z
      .string()
      .trim()
      .max(600, "Alamat pengiriman maksimal 600 karakter.")
      .optional()
      .or(z.literal("")),
    deliveryLatitude: optionalLatitudeSchema,
    deliveryLongitude: optionalLongitudeSchema,
    deliveryNotes: z
      .string()
      .trim()
      .max(400, "Catatan pesanan maksimal 400 karakter.")
      .optional()
      .or(z.literal("")),
    deliverySlotLabel: z
      .string()
      .trim()
      .max(80, "Slot waktu pengiriman maksimal 80 karakter.")
      .optional()
      .or(z.literal("")),
    voucherCode: z
      .string()
      .trim()
      .max(40, "Kode voucher maksimal 40 karakter.")
      .optional()
      .or(z.literal("")),
    redeemPoints: z.coerce.number().int().min(0).max(1000000).optional().default(0),
    items: z
      .array(publicCheckoutItemSchema)
      .min(1, "Keranjang belanja masih kosong.")
      .max(80, "Maksimal 80 item per pesanan online."),
  })
  .superRefine((data, ctx) => {
    if (
      data.fulfillmentType === "DELIVERY" &&
      (!data.deliveryAddress || data.deliveryAddress.trim().length < 6)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["deliveryAddress"],
        message:
          "Alamat lengkap wajib diisi (minimal 6 karakter) untuk layanan Antar Kurir.",
      });
    }
    const hasLat = data.deliveryLatitude !== undefined && data.deliveryLatitude !== null;
    const hasLng = data.deliveryLongitude !== undefined && data.deliveryLongitude !== null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["deliveryLatitude"],
        message: "Koordinat latitude dan longitude harus diisi berpasangan.",
      });
    }
  });

export const updateOrderStatusSchema = z.object({
  nextStatus: z.enum([
    "CONFIRMED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "READY_FOR_PICKUP",
  ]),
  paymentStatus: z.enum(ONLINE_PAYMENT_STATUSES).optional(),
  paymentReference: z
    .string()
    .trim()
    .max(120, "Referensi pembayaran maksimal 120 karakter.")
    .optional()
    .or(z.literal("")),
});

export const completeOnlineOrderSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  paymentReference: z
    .string()
    .trim()
    .max(120, "Referensi pembayaran maksimal 120 karakter.")
    .optional()
    .or(z.literal("")),
  notes: z
    .string()
    .trim()
    .max(300, "Catatan penyelesaian maksimal 300 karakter.")
    .optional()
    .or(z.literal("")),
});

export const cancelOnlineOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Alasan pembatalan minimal 3 karakter.")
    .max(300, "Alasan pembatalan maksimal 300 karakter."),
});

export const listOnlineOrdersQuerySchema = z.object({
  status: z.enum([...ONLINE_ORDER_STATUSES, "ALL"] as const).optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const storeOnlineConfigSchema = z
  .object({
    isOnlineEnabled: z.boolean().optional(),
    onlineDeliveryEnabled: z.boolean().optional(),
    onlinePickupEnabled: z.boolean().optional(),
    deliveryFee: nonNegativeMoneySchema.optional(),
    deliveryFeePerKm: nonNegativeMoneySchema.optional(),
    maxDeliveryRadiusKm: optionalMaxRadiusKmSchema,
    latitude: optionalLatitudeSchema,
    longitude: optionalLongitudeSchema,
    minOrderAmount: nonNegativeMoneySchema.optional(),
    freeDeliveryMinAmount: z
      .union([nonNegativeMoneySchema, z.literal(""), z.null()])
      .optional(),
    onlineWhatsapp: z.string().trim().max(30).optional().or(z.literal("")),
    onlinePaymentNotes: z
      .string()
      .trim()
      .max(600)
      .optional()
      .or(z.literal("")),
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
  });

export const submitOrderReviewSchema = z.object({
  rating: z.coerce
    .number()
    .int("Rating harus berupa bilangan bulat 1 sampai 5.")
    .min(1, "Rating minimal 1 bintang.")
    .max(5, "Rating maksimal 5 bintang."),
  comment: z
    .string()
    .trim()
    .max(500, "Ulasan maksimal 500 karakter.")
    .optional()
    .nullable()
    .or(z.literal("")),
});

export const savePushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("Endpoint push notification tidak valid.")
    .max(500),
  p256dh: z.string().trim().min(10, "Kunci p256dh tidak valid.").max(255),
  authKey: z.string().trim().min(10, "Kunci auth tidak valid.").max(255),
  orderNumber: z.string().trim().max(64).optional().nullable(),
});

export const midtransWebhookSchema = z.object({
  order_id: z.string().trim().min(1).max(80),
  status_code: z.union([z.string(), z.number()]).transform((v) => String(v)),
  gross_amount: z.union([z.string(), z.number()]).transform((v) => String(v)),
  signature_key: z.string().trim().min(16).max(200),
  transaction_status: z.string().trim().min(1).max(40),
  fraud_status: z.string().trim().max(40).optional(),
  transaction_id: z.string().trim().max(120).optional(),
  payment_type: z.string().trim().max(60).optional(),
});

export const simulatePaymentSchema = z.object({
  action: z.enum(["PAID", "EXPIRE"]),
});

export type PublicCheckoutInput = z.infer<typeof publicCheckoutSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type CompleteOnlineOrderInput = z.infer<typeof completeOnlineOrderSchema>;
export type CancelOnlineOrderInput = z.infer<typeof cancelOnlineOrderSchema>;
export type StoreOnlineConfigInput = z.infer<typeof storeOnlineConfigSchema>;
export type SubmitOrderReviewInput = z.infer<typeof submitOrderReviewSchema>;
export type SavePushSubscriptionInput = z.infer<typeof savePushSubscriptionSchema>;
