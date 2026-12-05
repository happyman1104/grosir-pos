import { NextResponse, type NextRequest } from "next/server";
import { setProductStatusSchema } from "@/features/inventory/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { productService } from "@/server/services/product.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ productId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { productId } = await context.params;

    const body = await request.json();
    const parsed = setProductStatusSchema.parse(body);
    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await productService.setProductStatus(
      auth,
      productId,
      parsed.isActive,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: parsed.isActive
        ? `Produk "${updated.name}" berhasil diaktifkan kembali.`
        : `Produk "${updated.name}" berhasil diarsipkan.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
