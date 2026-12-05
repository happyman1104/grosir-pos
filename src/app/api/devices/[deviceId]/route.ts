import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { deviceService } from "@/server/services/device.service";

const updateDeviceSchema = z
  .object({
    deviceName: z
      .string()
      .trim()
      .min(3, "Nama perangkat minimal 3 karakter.")
      .max(100, "Nama perangkat maksimal 100 karakter.")
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (val) => val.deviceName !== undefined || val.isActive !== undefined,
    {
      message: "Minimal satu perubahan (nama atau status aktif) harus diisi.",
    },
  );

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ deviceId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const { deviceId } = await context.params;
    const body = await request.json();
    const parsed = updateDeviceSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await deviceService.updateDevice(auth, deviceId, {
      deviceName: parsed.deviceName,
      isActive: parsed.isActive,
      ipAddress,
    });

    const statusLabel =
      parsed.isActive !== undefined
        ? updated.isActive
          ? "diaktifkan kembali"
          : "dinonaktifkan"
        : "diperbarui";

    return NextResponse.json({
      success: true,
      message: `Perangkat ${updated.deviceCode} (${updated.deviceName}) berhasil ${statusLabel}.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
