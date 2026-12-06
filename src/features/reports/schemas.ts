import { z } from "zod";
import { getJakartaDateString, isValidCalendarDate } from "@/lib/date";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const salesReportQuerySchema = z
  .object({
    startDate: z
      .string()
      .regex(DATE_REGEX, "Format tanggal mulai harus YYYY-MM-DD.")
      .refine(
        isValidCalendarDate,
        "Tanggal mulai bukan tanggal kalender yang valid.",
      )
      .optional(),
    endDate: z
      .string()
      .regex(DATE_REGEX, "Format tanggal akhir harus YYYY-MM-DD.")
      .refine(
        isValidCalendarDate,
        "Tanggal akhir bukan tanggal kalender yang valid.",
      )
      .optional(),
    scope: z.enum(["CURRENT_STORE", "ALL_STORES"]).optional().default("CURRENT_STORE"),
  })
  .transform((val) => {
    const today = getJakartaDateString();
    const endDate = val.endDate ?? today;
    const startDate = val.startDate ?? endDate;
    return {
      startDate,
      endDate,
      scope: val.scope,
    };
  })
  .refine((val) => val.startDate <= val.endDate, {
    message: "Tanggal mulai tidak boleh lebih besar dari tanggal akhir.",
    path: ["startDate"],
  })
  .refine(
    (val) => {
      const start = new Date(`${val.startDate}T00:00:00.000+07:00`).getTime();
      const end = new Date(`${val.endDate}T00:00:00.000+07:00`).getTime();
      const diffDays = Math.floor((end - start) / (1000 * 60 * 60 * 24));
      return diffDays <= 366;
    },
    {
      message: "Rentang laporan maksimal adalah 366 hari.",
      path: ["endDate"],
    },
  );

export type SalesReportQueryInput = z.infer<typeof salesReportQuerySchema>;

export const inventoryReportQuerySchema = z.object({
  scope: z
    .enum(["CURRENT_STORE", "ALL_STORES"])
    .optional()
    .default("CURRENT_STORE"),
  deadStockDays: z.coerce
    .number()
    .int()
    .refine((val): val is 30 | 60 | 90 => val === 30 || val === 60 || val === 90, {
      message: "Periode barang tidak terjual harus 30, 60, atau 90 hari.",
    })
    .optional()
    .default(30),
});

export type InventoryReportQueryInput = z.infer<typeof inventoryReportQuerySchema>;
