import { NextResponse, type NextRequest } from "next/server";
import { productImageStorage } from "@/server/storage/image-storage";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ tenantId: string; filename: string }> },
) {
  const { tenantId, filename } = await context.params;
  const file = await productImageStorage.readProductImage({
    tenantId,
    filename,
  });

  if (!file) {
    return NextResponse.json(
      { success: false, message: "Gambar tidak ditemukan." },
      { status: 404 },
    );
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
