import { NextResponse, type NextRequest } from "next/server";
import { createSaleSchema } from "@/features/pos/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { saleService } from "@/server/services/sale.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const date = searchParams.get("date") ?? undefined;
    const limitParam = searchParams.get("limit");
    const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 50;
    const limit =
      !Number.isNaN(parsedLimit) && parsedLimit > 0 && parsedLimit <= 200
        ? parsedLimit
        : 50;

    const data = await saleService.listSales(auth, {
      search,
      date,
      limit,
    });

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
      requireDevice: true,
    });

    const body = await request.json();
    const parsed = createSaleSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const { sale, isDuplicate } = await saleService.createSale(
      auth,
      parsed,
      ipAddress,
    );

    return NextResponse.json(
      {
        success: true,
        message: isDuplicate
          ? `Transaksi ${sale.receiptNumber} sudah tercatat sebelumnya.`
          : `Transaksi ${sale.receiptNumber} berhasil disimpan.`,
        isDuplicate,
        data: sale,
      },
      { status: isDuplicate ? 200 : 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
