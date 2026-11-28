import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { deviceService } from "@/server/services/device.service";

const bindDeviceSchema = z.object({
  deviceId: z.string().uuid("ID perangkat tidak valid."),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext();
    const body = await request.json();
    const parsed = bindDeviceSchema.parse(body);

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

    const device = await deviceService.bindExistingDevice(auth, {
      deviceId: parsed.deviceId,
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: `Terminal terhubung ke perangkat ${device.deviceCode}.`,
      data: device,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
