import { NextResponse, type NextRequest } from "next/server";
import { buildProductsExcelBuffer } from "@/features/inventory/product-excel";
import { canViewCostPrice } from "@/features/inventory/redact";
import { getJakartaDateSegment } from "@/lib/date";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { catalogExcelLimiter } from "@/server/auth/rate-limit";
import { productService } from "@/server/services/product.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext();

    const rateStatus = catalogExcelLimiter.consume(`export:${auth.user.id}`);
    if (!rateStatus.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: `Terlalu banyak permintaan ekspor katalog. Coba lagi dalam ${rateStatus.retryAfterSeconds} detik.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateStatus.retryAfterSeconds) },
        },
      );
    }

    const { searchParams } = new URL(request.url);
    const mode =
      searchParams.get("mode") === "template" ? "template" : "catalog";
    const includeInactive = searchParams.get("includeInactive") === "true";

    const products =
      mode === "template"
        ? []
        : await productService.listProducts(auth, {
            includeInactive,
            limit: 2000,
          });

    const buffer = await buildProductsExcelBuffer({
      products,
      tenantName: auth.tenant.name,
      storeCode: auth.store.code,
      storeName: auth.store.name,
      includeCostPrice: canViewCostPrice(auth.role),
      mode,
    });

    const dateSegment = getJakartaDateSegment();
    const safeStoreCode = auth.store.code.replace(/[^A-Za-z0-9_-]/g, "");
    const filename =
      mode === "template"
        ? `Template-Impor-Produk-GrosirPOS.xlsx`
        : `Katalog-Produk-${safeStoreCode}-${dateSegment}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
