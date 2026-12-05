import { NextResponse, type NextRequest } from "next/server";
import { AppError, handleApiError, TooManyRequestsError } from "@/lib/errors";
import { requireAuthContext } from "@/server/auth/guard";
import { productImageUploadLimiter } from "@/server/auth/rate-limit";
import {
  MAX_IMAGE_BYTES,
  productImageStorage,
} from "@/server/storage/image-storage";

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuthContext({
      allowedRoles: ["OWNER", "ADMIN", "STOCK_KEEPER"],
    });

    const rateLimit = productImageUploadLimiter.consume(auth.user.id);
    if (!rateLimit.allowed) {
      throw new TooManyRequestsError(
        "Terlalu banyak unggahan foto produk. Silakan tunggu beberapa saat lalu coba lagi.",
        rateLimit.retryAfterSeconds,
      );
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const contentLength = Number(contentLengthHeader);
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_IMAGE_BYTES + MULTIPART_OVERHEAD_BYTES
      ) {
        throw new AppError(
          "Ukuran foto produk maksimal 2 MB.",
          413,
          "PAYLOAD_TOO_LARGE",
        );
      }
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new AppError("File foto produk wajib dipilih.", 400);
    }

    if (file.size === 0) {
      throw new AppError("File gambar kosong.", 400);
    }

    if (file.size > MAX_IMAGE_BYTES) {
      throw new AppError(
        "Ukuran foto produk maksimal 2 MB.",
        413,
        "PAYLOAD_TOO_LARGE",
      );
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
