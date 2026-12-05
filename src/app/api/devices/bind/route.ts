import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { deviceService } from "@/server/services/device.service";

const bindDeviceSchema = z.object({
  deviceId: z.string().uuid("ID perangkat tidak valid."),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const body = await request.json();
    const parsed = bindDeviceSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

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
