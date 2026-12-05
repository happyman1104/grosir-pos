import { NextResponse, type NextRequest } from "next/server";
import { createCustomerSchema } from "@/features/customers/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { customerService } from "@/server/services/customer.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const includeInactive = searchParams.get("includeInactive") === "true";

    const customers = await customerService.listCustomers(auth, {
      search,
      includeInactive,
    });

    return NextResponse.json({
      success: true,
      data: customers,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });

    const body = await request.json();
    const parsed = createCustomerSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const created = await customerService.createCustomer(
      auth,
      parsed,
      ipAddress,
    );

    return NextResponse.json(
      {
        success: true,
        message: `Pelanggan "${created.name}" (${created.code}) berhasil ditambahkan.`,
        data: created,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
