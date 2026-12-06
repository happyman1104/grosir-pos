import { randomUUID } from "crypto";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { AppError } from "@/lib/errors";

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

type AllowedImageExt = "jpg" | "png" | "webp";

function getUploadRoot(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.join(process.cwd(), "storage", "uploads", "products");
}

function getLegacyUploadRoot(): string {
  return path.join(process.cwd(), "public", "uploads", "products");
}

function resolveSafePath(
  rootDir: string,
  tenantId: string,
  filename?: string,
): string | null {
  const resolvedRoot = path.resolve(rootDir);
  const target = filename
    ? path.resolve(resolvedRoot, tenantId, filename)
    : path.resolve(resolvedRoot, tenantId);
  if (!target.startsWith(`${resolvedRoot}${path.sep}`)) {
    return null;
  }
  return target;
}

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

async function readIfExists(filePath: string): Promise<Buffer | null> {
  try {
    return await readFile(filePath);
  } catch {
    return null;
  }
}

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

    const uploadRoot = getUploadRoot();
    const filename = `${randomUUID()}.${detected.ext}`;
    const tenantDir = resolveSafePath(uploadRoot, params.tenantId);
    const targetFile = resolveSafePath(uploadRoot, params.tenantId, filename);
    if (!tenantDir || !targetFile) {
      throw new AppError("Lokasi penyimpanan foto tidak valid.", 400);
    }

    await mkdir(tenantDir, { recursive: true });
    await writeFile(targetFile, params.buffer);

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

    const uploadRoot = getUploadRoot();
    const legacyRoot = getLegacyUploadRoot();
    const primaryPath = resolveSafePath(
      uploadRoot,
      params.tenantId,
      params.filename,
    );
    if (!primaryPath) {
      return null;
    }

    let buffer = await readIfExists(primaryPath);
    if (!buffer && path.resolve(legacyRoot) !== path.resolve(uploadRoot)) {
      const legacyPath = resolveSafePath(
        legacyRoot,
        params.tenantId,
        params.filename,
      );
      if (legacyPath) {
        buffer = await readIfExists(legacyPath);
      }
    }

    if (!buffer) {
      return null;
    }

    const ext = path.extname(params.filename).toLowerCase();
    const contentType =
      ext === ".png"
        ? "image/png"
        : ext === ".webp"
          ? "image/webp"
          : "image/jpeg";
    return { buffer, contentType };
  },

  async deleteProductImageByUrl(
    tenantId: string,
    url: string | null | undefined,
  ): Promise<void> {
    if (!url || !SAFE_SEGMENT_RX.test(tenantId)) {
      return;
    }

    const prefix = `/api/uploads/products/${tenantId}/`;
    if (!url.startsWith(prefix)) {
      return;
    }

    const filename = url.slice(prefix.length);
    if (!SAFE_FILENAME_RX.test(filename)) {
      return;
    }

    const uploadRoot = getUploadRoot();
    const tenantDir = resolveSafePath(uploadRoot, tenantId);
    const targetPath = resolveSafePath(uploadRoot, tenantId, filename);
    if (
      !tenantDir ||
      !targetPath ||
      !targetPath.startsWith(`${tenantDir}${path.sep}`)
    ) {
      return;
    }

    try {
      await unlink(targetPath);
    } catch {
      // Abaikan ENOENT atau kegagalan hapus file agar tidak memutus alur update produk
    }
  },
};

function getDeliveryProofRoot(): string {
  const configured = process.env.DELIVERY_PROOF_UPLOAD_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.join(process.cwd(), "storage", "uploads", "delivery-proofs");
}

export const deliveryProofStorage = {
  async saveDeliveryProof(params: {
    tenantId: string;
    buffer: Buffer;
  }): Promise<{ url: string; contentType: string; sizeBytes: number }> {
    if (!SAFE_SEGMENT_RX.test(params.tenantId)) {
      throw new AppError("Tenant ID tidak valid.", 400);
    }

    if (params.buffer.length === 0) {
      throw new AppError("File foto bukti antar kosong.", 400);
    }

    if (params.buffer.length > MAX_IMAGE_BYTES) {
      throw new AppError("Ukuran foto bukti antar maksimal 2 MB.", 400);
    }

    const detected = detectImageFormat(params.buffer);
    if (!detected) {
      throw new AppError(
        "Format gambar tidak didukung. Gunakan file JPG, PNG, atau WEBP yang valid.",
        400,
      );
    }

    const rootDir = getDeliveryProofRoot();
    const filename = `${randomUUID()}.${detected.ext}`;
    const tenantDir = resolveSafePath(rootDir, params.tenantId);
    const targetFile = resolveSafePath(rootDir, params.tenantId, filename);
    if (!tenantDir || !targetFile) {
      throw new AppError("Lokasi penyimpanan foto tidak valid.", 400);
    }

    await mkdir(tenantDir, { recursive: true });
    await writeFile(targetFile, params.buffer);

    return {
      url: `/api/uploads/delivery-proofs/${params.tenantId}/${filename}`,
      contentType: detected.contentType,
      sizeBytes: params.buffer.length,
    };
  },

  async readDeliveryProof(params: {
    tenantId: string;
    filename: string;
  }): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (
      !SAFE_SEGMENT_RX.test(params.tenantId) ||
      !SAFE_FILENAME_RX.test(params.filename)
    ) {
      return null;
    }

    const rootDir = getDeliveryProofRoot();
    const filePath = resolveSafePath(rootDir, params.tenantId, params.filename);
    if (!filePath) {
      return null;
    }

    const buffer = await readIfExists(filePath);
    if (!buffer) {
      return null;
    }

    const ext = path.extname(params.filename).toLowerCase();
    const contentType =
      ext === ".png"
        ? "image/png"
        : ext === ".webp"
          ? "image/webp"
          : "image/jpeg";
    return { buffer, contentType };
  },
};
