import { z } from "zod";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const auditLogQuerySchema = z
  .object({
    startDate: z
      .string()
      .regex(DATE_REGEX, "Format tanggal mulai harus YYYY-MM-DD.")
      .optional(),
    endDate: z
      .string()
      .regex(DATE_REGEX, "Format tanggal akhir harus YYYY-MM-DD.")
      .optional(),
    action: z.string().trim().max(80).optional(),
    entityType: z.string().trim().max(50).optional(),
    scope: z
      .enum(["CURRENT_STORE", "ALL_STORES"])
      .optional()
      .default("ALL_STORES"),
    search: z.string().trim().max(150).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(30),
  })
  .refine(
    (val) => {
      if (val.startDate && val.endDate) {
        return val.startDate <= val.endDate;
      }
      return true;
    },
    {
      message: "Tanggal mulai tidak boleh lebih besar dari tanggal akhir.",
      path: ["startDate"],
    },
  );

export type AuditLogQueryInput = z.infer<typeof auditLogQuerySchema>;
