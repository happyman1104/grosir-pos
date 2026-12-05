import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { deviceService } from "@/server/services/device.service";

const registerDeviceSchema = z.object({
  deviceCode: z
    .string()
    .min(2, "Kode perangkat minimal 2 karakter.")
    .max(20, "Kode perangkat maksimal 20 karakter.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Kode perangkat hanya boleh huruf, angka, strip (-), atau underscore (_).",
    ),
  deviceName: z
    .string()
    .min(3, "Nama perangkat minimal 3 karakter.")
    .max(100, "Nama perangkat maksimal 100 karakter."),
  deviceFingerprint: z.string().max(255).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const body = await request.json();
    const parsed = registerDeviceSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const device = await deviceService.registerAndBindDevice(auth, {
      deviceCode: parsed.deviceCode,
      deviceName: parsed.deviceName,
      deviceFingerprint: parsed.deviceFingerprint,
      ipAddress,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Perangkat ${device.deviceCode} berhasil didaftarkan dan diikat.`,
        data: device,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
