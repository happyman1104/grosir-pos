import { NextResponse, type NextRequest } from "next/server";
import { saveProductSchema } from "@/features/inventory/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { productService } from "@/server/services/product.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const includeInactive = searchParams.get("includeInactive") === "true";

    const products = await productService.listProducts(auth, {
      search,
      includeInactive,
    });

    return NextResponse.json({
      success: true,
      data: products,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const body = await request.json();
    const parsed = saveProductSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const created = await productService.createProduct(auth, parsed, ipAddress);

    return NextResponse.json(
      {
        success: true,
        message: `Produk "${created.name}" berhasil ditambahkan.`,
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
