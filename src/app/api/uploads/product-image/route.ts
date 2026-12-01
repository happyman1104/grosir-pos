import { NextResponse, type NextRequest } from "next/server";
import { AppError, handleApiError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { productImageStorage } from "@/server/storage/image-storage";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new AppError("File foto produk wajib dipilih.", 400);
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const saved = await productImageStorage.saveProductImage({
      tenantId: auth.tenant.id,
      buffer,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Foto produk berhasil diunggah.",
        data: saved,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
