import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { opnameService } from "@/server/services/opname.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ opnameId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const { opnameId } = await context.params;
    const ipAddress = extractClientIpOrNull(request.headers);

    const finalized = await opnameService.finalizeOpname(
      auth,
      opnameId,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Stock Opname ${finalized.opnameNumber} berhasil difinalisasi. ${finalized.changedItemCount} produk disesuaikan saldonya.`,
      data: finalized,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
