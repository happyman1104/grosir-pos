import { NextResponse, type NextRequest } from "next/server";
import { redactProductCostList } from "@/features/inventory/redact";
import { saveProductSchema } from "@/features/inventory/schemas";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { productService } from "@/server/services/product.service";

function parseOptionalIntParam(
  raw: string | null,
  name: string,
  min: number,
  max?: number,
): number | undefined {
  if (raw === null || raw.trim() === "") return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new AppError(
      max !== undefined
        ? `Parameter ${name} harus berupa bilangan bulat antara ${min} sampai ${max}.`
        : `Parameter ${name} harus berupa bilangan bulat minimal ${min}.`,
      400,
    );
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < min ||
    (max !== undefined && parsed > max)
  ) {
    throw new AppError(
      max !== undefined
        ? `Parameter ${name} harus berupa bilangan bulat antara ${min} sampai ${max}.`
        : `Parameter ${name} harus berupa bilangan bulat minimal ${min}.`,
      400,
    );
  }
  return parsed;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const includeInactive = searchParams.get("includeInactive") === "true";
    const limit = parseOptionalIntParam(searchParams.get("limit"), "limit", 1, 500);
    const offset = parseOptionalIntParam(searchParams.get("offset"), "offset", 0);

    const products = await productService.listProducts(auth, {
      search,
      includeInactive,
      limit,
      offset,
    });

    return NextResponse.json({
      success: true,
      data: redactProductCostList(products, auth.role),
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

    const ipAddress = extractClientIpOrNull(request.headers);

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
