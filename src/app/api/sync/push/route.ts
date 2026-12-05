import { NextResponse, type NextRequest } from "next/server";
import { syncPushBodySchema } from "@/features/sync/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { syncService } from "@/server/services/sync.service";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
      requireDevice: true,
    });

    const body = await request.json();
    const parsed = syncPushBodySchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const result = await syncService.push(auth, parsed, ipAddress);

    return NextResponse.json({
      success: true,
      message: `${result.acceptedCount} transaksi tersinkron, ${result.rejectedCount} ditolak.`,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
