import { NextResponse, type NextRequest } from "next/server";
import { createOpnameSchema } from "@/features/inventory/schemas";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { opnameService } from "@/server/services/opname.service";
import { STOCK_OPNAME_STATUSES, type StockOpnameStatus } from "@/types/enums";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status")?.trim().toUpperCase();
    let status: StockOpnameStatus | undefined;

    if (statusParam && statusParam !== "ALL") {
      if (!STOCK_OPNAME_STATUSES.includes(statusParam as StockOpnameStatus)) {
        throw new AppError("Filter status Stock Opname tidak valid.", 400);
      }
      status = statusParam as StockOpnameStatus;
    }

    const opnames = await opnameService.listOpnames(auth, { status });

    return NextResponse.json({
      success: true,
      data: opnames,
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
    const parsed = createOpnameSchema.parse(body);
    const ipAddress = extractClientIpOrNull(request.headers);

    const created = await opnameService.createDraft(auth, parsed, ipAddress);

    return NextResponse.json(
      {
        success: true,
        message: `Draft Stock Opname ${created.opnameNumber} berhasil disimpan.`,
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
