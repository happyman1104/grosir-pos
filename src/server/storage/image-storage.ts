import { randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { AppError } from "@/lib/errors";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const UPLOAD_ROOT = path.join(process.cwd(), "public", "uploads", "products");

type AllowedImageExt = "jpg" | "png" | "webp";

function detectImageFormat(buffer: Buffer): {
  ext: AllowedImageExt;
  contentType: string;
} | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { ext: "png", contentType: "image/png" };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }

  return null;
}

const SAFE_SEGMENT_RX = /^[a-zA-Z0-9_-]+$/;
const SAFE_FILENAME_RX = /^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/;

export const productImageStorage = {
  async saveProductImage(params: {
    tenantId: string;
    buffer: Buffer;
  }): Promise<{ url: string; contentType: string; sizeBytes: number }> {
    if (!SAFE_SEGMENT_RX.test(params.tenantId)) {
      throw new AppError("Tenant ID tidak valid.", 400);
    }

    if (params.buffer.length === 0) {
      throw new AppError("File gambar kosong.", 400);
    }

    if (params.buffer.length > MAX_IMAGE_BYTES) {
      throw new AppError("Ukuran foto produk maksimal 2 MB.", 400);
    }

    const detected = detectImageFormat(params.buffer);
    if (!detected) {
      throw new AppError(
        "Format gambar tidak didukung. Gunakan file JPG, PNG, atau WEBP yang valid.",
        400,
      );
    }

    const filename = `${randomUUID()}.${detected.ext}`;
    const tenantDir = path.join(UPLOAD_ROOT, params.tenantId);
    await mkdir(tenantDir, { recursive: true });
    await writeFile(path.join(tenantDir, filename), params.buffer);

    return {
      url: `/api/uploads/products/${params.tenantId}/${filename}`,
      contentType: detected.contentType,
      sizeBytes: params.buffer.length,
    };
  },

  async readProductImage(params: {
    tenantId: string;
    filename: string;
  }): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (
      !SAFE_SEGMENT_RX.test(params.tenantId) ||
      !SAFE_FILENAME_RX.test(params.filename)
    ) {
      return null;
    }

    const filePath = path.join(UPLOAD_ROOT, params.tenantId, params.filename);
    try {
      const buffer = await readFile(filePath);
      const ext = path.extname(params.filename).toLowerCase();
      const contentType =
        ext === ".png"
          ? "image/png"
          : ext === ".webp"
            ? "image/webp"
            : "image/jpeg";
      return { buffer, contentType };
    } catch {
      return null;
    }
  },
};
