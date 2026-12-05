import { NextResponse, type NextRequest } from "next/server";
import { updateOpnameSchema } from "@/features/inventory/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { opnameService } from "@/server/services/opname.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ opnameId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { opnameId } = await context.params;

    const opname = await opnameService.getOpnameDetail(auth, opnameId);

    return NextResponse.json({
      success: true,
      data: opname,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ opnameId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { opnameId } = await context.params;

    const body = await request.json();
    const parsed = updateOpnameSchema.parse(body);
    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await opnameService.updateDraft(
      auth,
      opnameId,
      parsed,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Draft Stock Opname ${updated.opnameNumber} berhasil diperbarui.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ opnameId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });
    const { opnameId } = await context.params;
    const ipAddress = extractClientIpOrNull(request.headers);

    const cancelled = await opnameService.cancelDraft(
      auth,
      opnameId,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Draft Stock Opname ${cancelled.opnameNumber} telah dibatalkan.`,
      data: cancelled,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
