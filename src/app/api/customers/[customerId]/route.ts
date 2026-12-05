import { NextResponse, type NextRequest } from "next/server";
import { updateCustomerSchema } from "@/features/customers/schemas";
import { handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { extractClientIpOrNull } from "@/server/auth/rate-limit";
import { customerService } from "@/server/services/customer.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ customerId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });
    const { customerId } = await context.params;

    const detail = await customerService.getCustomerDetail(auth, customerId);

    return NextResponse.json({
      success: true,
      data: detail,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ customerId: string }> },
) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "CASHIER"],
    });

    const { customerId } = await context.params;
    const body = await request.json();
    const parsed = updateCustomerSchema.parse(body);

    const ipAddress = extractClientIpOrNull(request.headers);

    const updated = await customerService.updateCustomer(
      auth,
      customerId,
      parsed,
      ipAddress,
    );

    return NextResponse.json({
      success: true,
      message: `Data pelanggan "${updated.name}" berhasil diperbarui.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
