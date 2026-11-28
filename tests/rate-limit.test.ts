import { describe, expect, it } from "vitest";
import { createRateLimiter, extractClientIp } from "@/server/auth/rate-limit";

describe("Auth Sliding-Window Rate Limiter", () => {
  it("allows requests up to maxAttempts and blocks subsequent ones until window expires", () => {
    const limiter = createRateLimiter({
      maxAttempts: 3,
      windowMs: 60_000,
    });
    const t0 = 1_700_000_000_000;

    expect(limiter.consume("ip1:user@a.com", t0).allowed).toBe(true);
    expect(limiter.consume("ip1:user@a.com", t0 + 1000).allowed).toBe(true);
    expect(limiter.consume("ip1:user@a.com", t0 + 2000).remaining).toBe(0);

    const blocked = limiter.check("ip1:user@a.com", t0 + 5000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(55);

    // Setelah window 60 detik berlalu dari percobaan pertama (t0), tersisa 2 percobaan aktif -> remaining = 1
    const afterFirstExpires = limiter.check("ip1:user@a.com", t0 + 60_500);
    expect(afterFirstExpires.allowed).toBe(true);
    expect(afterFirstExpires.remaining).toBe(1);

    // Setelah t0 + 61_000, percobaan kedua (t0 + 1000) juga sudah kedaluwarsa -> remaining = 2
    const afterSecondExpires = limiter.check("ip1:user@a.com", t0 + 61_000);
    expect(afterSecondExpires.allowed).toBe(true);
    expect(afterSecondExpires.remaining).toBe(2);
  });

  it("resets counter for a specific key without affecting other keys", () => {
    const limiter = createRateLimiter({ maxAttempts: 2, windowMs: 60_000 });
    const t0 = 1_700_000_000_000;

    limiter.consume("key-a", t0);
    limiter.consume("key-a", t0 + 100);
    limiter.consume("key-b", t0);
    limiter.consume("key-b", t0 + 100);

    expect(limiter.check("key-a", t0 + 200).allowed).toBe(false);
    limiter.reset("key-a");

    expect(limiter.check("key-a", t0 + 200).allowed).toBe(true);
    expect(limiter.check("key-b", t0 + 200).allowed).toBe(false);
  });

  it("extracts first client IP safely from proxy headers", () => {
    const h1 = new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" });
    expect(extractClientIp(h1)).toBe("203.0.113.10");

    const h2 = new Headers({ "x-real-ip": "198.51.100.5" });
    expect(extractClientIp(h2)).toBe("198.51.100.5");

    expect(extractClientIp(new Headers())).toBe("unknown");
  });
});
