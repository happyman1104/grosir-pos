import { NextResponse, type NextRequest } from "next/server";
import { syncPushBodySchema } from "@/features/sync/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { syncService } from "@/server/services/sync.service";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
      requireDevice: true,
    });

    const body = await request.json();
    const parsed = syncPushBodySchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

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
