import { z } from "zod";
import {
  nonNegativeMoneyString,
  positiveMoneyString,
} from "@/lib/decimal-schema";

export const openShiftSchema = z.object({
  openingCash: nonNegativeMoneyString(),
  openingNotes: z.string().trim().max(500).nullable().optional(),
});

export const addShiftCashMovementSchema = z.object({
  movementType: z.enum(["CASH_IN", "CASH_OUT"]),
  amount: positiveMoneyString(),
  reason: z
    .string()
    .trim()
    .min(3, "Keterangan kas masuk/keluar minimal 3 karakter.")
    .max(255, "Keterangan maksimal 255 karakter."),
});

export const closeShiftSchema = z.object({
  closingCashActual: nonNegativeMoneyString(),
  closingNotes: z.string().trim().max(500).nullable().optional(),
});

export type OpenShiftInput = z.infer<typeof openShiftSchema>;
export type AddShiftCashMovementInput = z.infer<
  typeof addShiftCashMovementSchema
>;
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;
