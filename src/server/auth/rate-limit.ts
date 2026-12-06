export interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
  maxEntries?: number;
}

export interface RateLimitStatus {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  timestamps: number[];
}

export interface RateLimiter {
  check: (key: string, now?: number) => RateLimitStatus;
  consume: (key: string, now?: number) => RateLimitStatus;
  reset: (key: string) => void;
  clearAll: () => void;
}

/**
 * Sliding-window in-memory rate limiter dengan batas kapasitas memori
 * untuk melindungi endpoint autentikasi dari serangan brute-force.
 */
export function createRateLimiter(config: RateLimitConfig): RateLimiter {
  const buckets = new Map<string, Bucket>();
  const maxEntries = config.maxEntries ?? 5000;

  function pruneStale(now: number) {
    if (buckets.size <= maxEntries) return;
    const cutoff = now - config.windowMs;
    for (const [k, bucket] of buckets.entries()) {
      const fresh = bucket.timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        buckets.delete(k);
      } else {
        bucket.timestamps = fresh;
      }
    }
    // Jika masih penuh, hapus entry paling lama (FIFO order Map)
    while (buckets.size > maxEntries) {
      const oldestKey = buckets.keys().next().value;
      if (!oldestKey) break;
      buckets.delete(oldestKey);
    }
  }

  function getFreshTimestamps(key: string, now: number): number[] {
    const bucket = buckets.get(key);
    if (!bucket) return [];
    const cutoff = now - config.windowMs;
    const fresh = bucket.timestamps.filter((t) => t > cutoff);
    if (fresh.length === 0) {
      buckets.delete(key);
    } else if (fresh.length !== bucket.timestamps.length) {
      bucket.timestamps = fresh;
    }
    return fresh;
  }

  function buildStatus(fresh: number[], now: number): RateLimitStatus {
    if (fresh.length >= config.maxAttempts) {
      const oldest = fresh[0] ?? now;
      const retryAfterMs = Math.max(1000, oldest + config.windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }
    return {
      allowed: true,
      remaining: Math.max(0, config.maxAttempts - fresh.length),
      retryAfterSeconds: 0,
    };
  }

  return {
    check(key: string, now = Date.now()): RateLimitStatus {
      const fresh = getFreshTimestamps(key, now);
      return buildStatus(fresh, now);
    },

    consume(key: string, now = Date.now()): RateLimitStatus {
      pruneStale(now);
      const fresh = getFreshTimestamps(key, now);
      if (fresh.length >= config.maxAttempts) {
        return buildStatus(fresh, now);
      }
      const next = [...fresh, now];
      buckets.set(key, { timestamps: next });
      return {
        allowed: true,
        remaining: Math.max(0, config.maxAttempts - next.length),
        retryAfterSeconds: 0,
      };
    },

    reset(key: string) {
      buckets.delete(key);
    },

    clearAll() {
      buckets.clear();
    },
  };
}

// Singleton limiters yang bertahan antar hot-reload pada development server
const globalForRateLimit = globalThis as unknown as {
  loginAccountLimiter?: RateLimiter;
  loginEmailLimiter?: RateLimiter;
  loginIpLimiter?: RateLimiter;
  registerIpLimiter?: RateLimiter;
  changePasswordLimiter?: RateLimiter;
  publicOrderIpLimiter?: RateLimiter;
  publicOrderTrackIpLimiter?: RateLimiter;
  consumerLoginLimiter?: RateLimiter;
  consumerLoginIpLimiter?: RateLimiter;
  consumerLoginPhoneLimiter?: RateLimiter;
  consumerRegisterLimiter?: RateLimiter;
  consumerChangePasswordLimiter?: RateLimiter;
  reportQueryLimiter?: RateLimiter;
  reportExportLimiter?: RateLimiter;
  productImageUploadLimiter?: RateLimiter;
  staffCreateLimiter?: RateLimiter;
  supervisorPinLimiter?: RateLimiter;
  catalogExcelLimiter?: RateLimiter;
  chatMessageLimiter?: RateLimiter;
};

/** Maks 8 percobaan login gagal per kombinasi IP + Email dalam 15 menit */
export const loginAccountLimiter =
  globalForRateLimit.loginAccountLimiter ??
  createRateLimiter({
    maxAttempts: 8,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 12 percobaan login gagal per Email (lintas IP) dalam 15 menit */
export const loginEmailLimiter =
  globalForRateLimit.loginEmailLimiter ??
  createRateLimiter({
    maxAttempts: 12,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 30 percobaan login gagal per IP (lintas akun) dalam 15 menit */
export const loginIpLimiter =
  globalForRateLimit.loginIpLimiter ??
  createRateLimiter({
    maxAttempts: 30,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 10 registrasi toko per IP dalam 1 jam */
export const registerIpLimiter =
  globalForRateLimit.registerIpLimiter ??
  createRateLimiter({
    maxAttempts: 10,
    windowMs: 60 * 60 * 1000,
  });

/** Maks 8 percobaan ubah kata sandi per akun dalam 15 menit */
export const changePasswordLimiter =
  globalForRateLimit.changePasswordLimiter ??
  createRateLimiter({
    maxAttempts: 8,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 15 pesanan online publik per IP dalam 15 menit */
export const publicOrderIpLimiter =
  globalForRateLimit.publicOrderIpLimiter ??
  createRateLimiter({
    maxAttempts: 15,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 60 pelacakan pesanan publik per IP dalam 15 menit */
export const publicOrderTrackIpLimiter =
  globalForRateLimit.publicOrderTrackIpLimiter ??
  createRateLimiter({
    maxAttempts: 60,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 8 percobaan login pelanggan gagal per kombinasi IP + No. WA dalam 15 menit */
export const consumerLoginLimiter =
  globalForRateLimit.consumerLoginLimiter ??
  createRateLimiter({
    maxAttempts: 8,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 30 percobaan login pelanggan gagal per IP dalam 15 menit */
export const consumerLoginIpLimiter =
  globalForRateLimit.consumerLoginIpLimiter ??
  createRateLimiter({
    maxAttempts: 30,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 10 percobaan login pelanggan gagal per No. WA (lintas IP) dalam 15 menit */
export const consumerLoginPhoneLimiter =
  globalForRateLimit.consumerLoginPhoneLimiter ??
  createRateLimiter({
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 10 registrasi akun pelanggan per IP dalam 1 jam */
export const consumerRegisterLimiter =
  globalForRateLimit.consumerRegisterLimiter ??
  createRateLimiter({
    maxAttempts: 10,
    windowMs: 60 * 60 * 1000,
  });

/** Maks 8 percobaan ubah kata sandi per akun pembeli dalam 15 menit */
export const consumerChangePasswordLimiter =
  globalForRateLimit.consumerChangePasswordLimiter ??
  createRateLimiter({
    maxAttempts: 8,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 30 permintaan laporan penjualan per user dalam 10 menit */
export const reportQueryLimiter =
  globalForRateLimit.reportQueryLimiter ??
  createRateLimiter({
    maxAttempts: 30,
    windowMs: 10 * 60 * 1000,
  });

/** Maks 6 ekspor Excel laporan per user dalam 10 menit */
export const reportExportLimiter =
  globalForRateLimit.reportExportLimiter ??
  createRateLimiter({
    maxAttempts: 6,
    windowMs: 10 * 60 * 1000,
  });

/** Maks 30 unggahan foto produk per user dalam 10 menit */
export const productImageUploadLimiter =
  globalForRateLimit.productImageUploadLimiter ??
  createRateLimiter({
    maxAttempts: 30,
    windowMs: 10 * 60 * 1000,
  });

/** Maks 20 pembuatan akun staf per tenant dalam 15 menit */
export const staffCreateLimiter =
  globalForRateLimit.staffCreateLimiter ??
  createRateLimiter({
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 5 percobaan gagal PIN Supervisor per user dalam 15 menit */
export const supervisorPinLimiter =
  globalForRateLimit.supervisorPinLimiter ??
  createRateLimiter({
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
  });

/** Maks 15 permintaan ekspor/impor Excel katalog per user dalam 10 menit */
export const catalogExcelLimiter =
  globalForRateLimit.catalogExcelLimiter ??
  createRateLimiter({
    maxAttempts: 15,
    windowMs: 10 * 60 * 1000,
  });

/** Maks 30 pesan chat per pengirim dalam 2 menit */
export const chatMessageLimiter =
  globalForRateLimit.chatMessageLimiter ??
  createRateLimiter({
    maxAttempts: 30,
    windowMs: 2 * 60 * 1000,
  });

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.loginAccountLimiter = loginAccountLimiter;
  globalForRateLimit.loginEmailLimiter = loginEmailLimiter;
  globalForRateLimit.loginIpLimiter = loginIpLimiter;
  globalForRateLimit.registerIpLimiter = registerIpLimiter;
  globalForRateLimit.changePasswordLimiter = changePasswordLimiter;
  globalForRateLimit.publicOrderIpLimiter = publicOrderIpLimiter;
  globalForRateLimit.publicOrderTrackIpLimiter = publicOrderTrackIpLimiter;
  globalForRateLimit.consumerLoginLimiter = consumerLoginLimiter;
  globalForRateLimit.consumerLoginIpLimiter = consumerLoginIpLimiter;
  globalForRateLimit.consumerLoginPhoneLimiter = consumerLoginPhoneLimiter;
  globalForRateLimit.consumerRegisterLimiter = consumerRegisterLimiter;
  globalForRateLimit.consumerChangePasswordLimiter =
    consumerChangePasswordLimiter;
  globalForRateLimit.reportQueryLimiter = reportQueryLimiter;
  globalForRateLimit.reportExportLimiter = reportExportLimiter;
  globalForRateLimit.productImageUploadLimiter = productImageUploadLimiter;
  globalForRateLimit.staffCreateLimiter = staffCreateLimiter;
  globalForRateLimit.supervisorPinLimiter = supervisorPinLimiter;
  globalForRateLimit.catalogExcelLimiter = catalogExcelLimiter;
  globalForRateLimit.chatMessageLimiter = chatMessageLimiter;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!cleaned) return true;
  if (
    cleaned === "::1" ||
    cleaned === "localhost" ||
    cleaned.startsWith("127.") ||
    cleaned.startsWith("10.") ||
    cleaned.startsWith("192.168.") ||
    cleaned.startsWith("fc") ||
    cleaned.startsWith("fd") ||
    cleaned.startsWith("fe80:")
  ) {
    return true;
  }
  const match172 = /^172\.(\d+)\./.exec(cleaned);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function normalizeValidIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^\[|\]$/g, "");
  if (!cleaned || cleaned.length > 45) return null;

  // Cek literal IPv4 (4 oktet 0..255)
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(cleaned);
  if (ipv4Match) {
    for (let i = 1; i <= 4; i++) {
      const octet = Number(ipv4Match[i]);
      if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    }
    return cleaned;
  }

  // Cek literal IPv6 (minimal 2 titik dua dan hanya heksadesimal / titik dua / ipv4-mapped)
  if (
    cleaned.includes(":") &&
    /^[0-9a-fA-F:.]+$/.test(cleaned) &&
    cleaned.split(":").length >= 3
  ) {
    return cleaned.toLowerCase();
  }

  return null;
}

export function extractClientIp(headers: Headers): string {
  const trustedProxy = (process.env.TRUSTED_PROXY ?? "").trim().toLowerCase();
  if (trustedProxy === "none") {
    return "unknown";
  }

  if (trustedProxy === "cloudflare") {
    const cfIp = normalizeValidIp(headers.get("cf-connecting-ip"));
    if (cfIp) return cfIp;
  }

  if (trustedProxy === "vercel" || process.env.VERCEL === "1") {
    const vercelFwd = headers.get("x-vercel-forwarded-for");
    if (vercelFwd) {
      const first = normalizeValidIp(vercelFwd.split(",")[0]);
      if (first) return first;
    }
  }

  const realIp = normalizeValidIp(headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((p) => normalizeValidIp(p))
      .filter((p): p is string => Boolean(p));
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!isPrivateOrLoopbackIp(parts[i])) {
        return parts[i];
      }
    }
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  return "unknown";
}

/**
 * Versi aman untuk kolom AuditLog.ipAddress (VARCHAR 45):
 * mengembalikan null bila IP tidak dikenali, tidak pernah melebihi 45 karakter.
 */
export function extractClientIpOrNull(headers: Headers): string | null {
  const ip = extractClientIp(headers);
  if (ip === "unknown" || ip.length > 45) return null;
  return ip;
}
