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
  loginIpLimiter?: RateLimiter;
  registerIpLimiter?: RateLimiter;
  changePasswordLimiter?: RateLimiter;
  publicOrderIpLimiter?: RateLimiter;
};

/** Maks 8 percobaan login gagal per kombinasi IP + Email dalam 15 menit */
export const loginAccountLimiter =
  globalForRateLimit.loginAccountLimiter ??
  createRateLimiter({
    maxAttempts: 8,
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

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.loginAccountLimiter = loginAccountLimiter;
  globalForRateLimit.loginIpLimiter = loginIpLimiter;
  globalForRateLimit.registerIpLimiter = registerIpLimiter;
  globalForRateLimit.changePasswordLimiter = changePasswordLimiter;
  globalForRateLimit.publicOrderIpLimiter = publicOrderIpLimiter;
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}
