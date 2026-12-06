import { NextResponse, type NextRequest } from "next/server";
import { savePromoVoucherSchema } from "@/features/loyalty/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { loyaltyRepository } from "@/server/repositories/loyalty.repository";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN"],
    });

    const { searchParams } = new URL(request.url);
    const statusRaw = searchParams.get("status")?.trim().toUpperCase();
    const status: "ACTIVE" | "INACTIVE" | "ALL" =
      statusRaw === "ACTIVE" || statusRaw === "INACTIVE" ? statusRaw : "ALL";
    const search = searchParams.get("search") ?? undefined;

    const [vouchers, loyaltyConfig] = await Promise.all([
      loyaltyRepository.listVouchersByTenant({
        tenantId: auth.tenant.id,
        status,
        search,
      }),
      loyaltyRepository.getLoyaltyConfig(auth.tenant.id),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        vouchers,
        loyaltyConfig,
      },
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
    const parsed = savePromoVoucherSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);
    const created = await loyaltyRepository.createVoucher({
      tenantId: auth.tenant.id,
      storeId: auth.store.id,
      actorUserId: auth.user.id,
      deviceId: auth.device?.id ?? null,
      ipAddress,
      input: parsed,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Voucher "${created.code}" berhasil dibuat.`,
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
