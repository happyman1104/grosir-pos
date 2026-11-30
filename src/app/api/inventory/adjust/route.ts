import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { inventoryService } from "@/server/services/inventory.service";
import { STOCK_MOVEMENT_TYPES } from "@/types/enums";

const adjustStockSchema = z.object({
  productId: z.string().uuid("ID produk tidak valid."),
  productUnitId: z.string().uuid().nullable().optional(),
  movementType: z.enum(STOCK_MOVEMENT_TYPES),
  qty: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Number(val)) && Number(val) > 0, {
      message: "Kuantitas harus lebih besar dari 0.",
    }),
  unitCost: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || (!Number.isNaN(Number(val)) && Number(val) >= 0),
      {
        message: "Harga modal tidak valid.",
      },
    )
    .nullable()
    .optional(),
  updateProductCost: z.boolean().optional().default(true),
  notes: z.string().max(500).nullable().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const body = await request.json();
    const parsed = adjustStockSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const result = await inventoryService.recordStockAdjustment(auth, {
      productId: parsed.productId,
      productUnitId: parsed.productUnitId ?? null,
      movementType: parsed.movementType,
      qty: parsed.qty,
      unitCost:
        parsed.unitCost && parsed.unitCost !== "" ? parsed.unitCost : null,
      updateProductCost: parsed.updateProductCost,
      notes: parsed.notes ?? null,
      ipAddress,
    });

    const hppUpdatedMsg =
      result.updatedCostPrice !== null &&
      result.previousCostPrice !== null &&
      result.updatedCostPrice !== result.previousCostPrice
        ? ` HPP diperbarui (Moving Average): Rp ${Number(result.previousCostPrice).toLocaleString("id-ID")} → Rp ${Number(result.updatedCostPrice).toLocaleString("id-ID")}.`
        : "";

    return NextResponse.json({
      success: true,
      message: `Mutasi stok berhasil dicatat.${hppUpdatedMsg}`,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
