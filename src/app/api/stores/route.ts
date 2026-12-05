import { NextResponse, type NextRequest } from "next/server";
import { createStoreSchema } from "@/features/settings/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { settingsService } from "@/server/services/settings.service";

export async function GET() {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });
    const stores = await settingsService.listStores(auth);

    return NextResponse.json({
      success: true,
      data: stores,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const body = await request.json();
    const parsed = createStoreSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const created = await settingsService.createStore(auth, parsed, ipAddress);

    return NextResponse.json(
      {
        success: true,
        message: `Cabang [${created.code}] ${created.name} berhasil ditambahkan.`,
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
