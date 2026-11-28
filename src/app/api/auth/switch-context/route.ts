import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { authService } from "@/server/services/auth.service";

const switchContextSchema = z.object({
  tenantId: z.string().uuid().optional(),
  storeId: z.string().uuid("ID outlet tidak valid."),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = switchContextSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const updatedContext = await authService.switchContext({
      tenantId: parsed.tenantId,
      storeId: parsed.storeId,
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: "Berhasil berpindah outlet.",
      data: updatedContext,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
