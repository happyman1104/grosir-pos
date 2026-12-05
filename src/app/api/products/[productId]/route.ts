import { NextResponse, type NextRequest } from "next/server";
import { redactProductCost } from "@/features/inventory/redact";
import { saveProductSchema } from "@/features/inventory/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { productService } from "@/server/services/product.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ productId: string }> },
) {
  try {
    const auth = await requireAuthContext();
    const { productId } = await context.params;
    const product = await productService.getProductDetail(auth, productId);

    return NextResponse.json({
      success: true,
      data: redactProductCost(product, auth.role),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ productId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { productId } = await context.params;

    const body = await request.json();
    const parsed = saveProductSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await productService.updateProduct(
      auth,
      productId,
      parsed,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Produk "${updated.name}" berhasil diperbarui.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
