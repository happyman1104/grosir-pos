import { Prisma } from "@prisma/client";
import { ConflictError } from "@/lib/errors";

export class OptimisticLockError extends Error {
  constructor(message = "Konflik versi data saat transaksi bersamaan.") {
    super(message);
    this.name = "OptimisticLockError";
  }
}

/**
 * Mengecek apakah error berasal dari konflik konkuren yang aman untuk di-retry:
 * - OptimisticLockError (versi StockBalance berubah di tengah transaksi)
 * - Prisma P2034 (write conflict / deadlock transaksi)
 * - Prisma P2002 (tabrakan nomor struk / retur / insert awal StockBalance bersamaan)
 */
export function isRetryableTransactionError(error: unknown): boolean {
  if (error instanceof OptimisticLockError) {
    return true;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2034" || error.code === "P2002";
  }

  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWithTransactionRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    exhaustedMessage?: string;
  },
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? 4;
  const baseDelayMs = options?.baseDelayMs ?? 25;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (!isRetryableTransactionError(error) || attempt === maxAttempts) {
        break;
      }
      const jitter = Math.floor(Math.random() * 20);
      await sleep(baseDelayMs * attempt + jitter);
    }
  }

  if (lastError instanceof OptimisticLockError) {
    throw new ConflictError(
      options?.exhaustedMessage ??
        "Terjadi transaksi bersamaan pada produk yang sama. Silakan coba lagi.",
    );
  }

  throw lastError;
}
