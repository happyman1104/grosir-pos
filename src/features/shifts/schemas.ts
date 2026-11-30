import { z } from "zod";

const nonNegativeDecimalString = z
  .string()
  .trim()
  .refine(
    (val) => val !== "" && !Number.isNaN(Number(val)) && Number(val) >= 0,
    {
      message: "Nominal harus berupa angka 0 atau lebih.",
    },
  );

const positiveDecimalString = z
  .string()
  .trim()
  .refine(
    (val) => val !== "" && !Number.isNaN(Number(val)) && Number(val) > 0,
    {
      message: "Nominal harus lebih besar dari 0.",
    },
  );

export const openShiftSchema = z.object({
  openingCash: nonNegativeDecimalString,
  openingNotes: z.string().trim().max(500).nullable().optional(),
});

export const addShiftCashMovementSchema = z.object({
  movementType: z.enum(["CASH_IN", "CASH_OUT"]),
  amount: positiveDecimalString,
  reason: z
    .string()
    .trim()
    .min(3, "Keterangan kas masuk/keluar minimal 3 karakter.")
    .max(255, "Keterangan maksimal 255 karakter."),
});

export const closeShiftSchema = z.object({
  closingCashActual: nonNegativeDecimalString,
  closingNotes: z.string().trim().max(500).nullable().optional(),
});

export type OpenShiftInput = z.infer<typeof openShiftSchema>;
export type AddShiftCashMovementInput = z.infer<
  typeof addShiftCashMovementSchema
>;
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;
