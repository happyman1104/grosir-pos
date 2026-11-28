import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { deviceService } from "@/server/services/device.service";

export async function GET() {
  try {
    const auth = await requireAuthContext();
    const devices = await deviceService.listStoreDevices(auth);

    return NextResponse.json({
      success: true,
      data: {
        activeDeviceId: auth.device?.id ?? null,
        devices,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
