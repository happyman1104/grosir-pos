import { describe, expect, it } from "vitest";
import { config as middlewareConfig } from "@/middleware";
import {
  PROTECTED_DASHBOARD_PREFIXES,
  validateMutationOrigin,
} from "@/server/auth/csrf";

describe("CSRF Origin Validation (API Mutations)", () => {
  it("always allows safe read methods (GET, HEAD, OPTIONS)", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const res = validateMutationOrigin({
        method,
        requestHost: "toko.example.com",
        requestProtocol: "https:",
        originHeader: "https://evil.example.net",
        refererHeader: null,
        secFetchSiteHeader: "cross-site",
        isProduction: true,
      });
      expect(res.allowed).toBe(true);
    }
  });

  it("allows same-origin POST/PATCH/DELETE requests", () => {
    const res = validateMutationOrigin({
      method: "POST",
      requestHost: "localhost:3000",
      requestProtocol: "http:",
      originHeader: "http://localhost:3000",
      refererHeader: "http://localhost:3000/pos",
      secFetchSiteHeader: "same-origin",
      isProduction: false,
    });
    expect(res.allowed).toBe(true);
  });

  it("blocks cross-origin POST and Origin: null", () => {
    const crossOrigin = validateMutationOrigin({
      method: "POST",
      requestHost: "toko.example.com",
      requestProtocol: "https:",
      originHeader: "https://attacker.example.com",
      refererHeader: null,
      secFetchSiteHeader: "same-origin",
      isProduction: true,
    });
    expect(crossOrigin.allowed).toBe(false);

    const nullOrigin = validateMutationOrigin({
      method: "DELETE",
      requestHost: "toko.example.com",
      requestProtocol: "https:",
      originHeader: "null",
      refererHeader: null,
      secFetchSiteHeader: null,
      isProduction: true,
    });
    expect(nullOrigin.allowed).toBe(false);
  });

  it("blocks cross-site Sec-Fetch-Site header even if Origin is absent", () => {
    const res = validateMutationOrigin({
      method: "POST",
      requestHost: "toko.example.com",
      requestProtocol: "https:",
      originHeader: null,
      refererHeader: null,
      secFetchSiteHeader: "cross-site",
      isProduction: true,
    });
    expect(res.allowed).toBe(false);
  });

  it("validates Referer fallback when Origin is absent", () => {
    const badReferer = validateMutationOrigin({
      method: "PATCH",
      requestHost: "toko.example.com",
      requestProtocol: "https:",
      originHeader: null,
      refererHeader: "https://phish.example.org/form",
      secFetchSiteHeader: null,
      isProduction: true,
    });
    expect(badReferer.allowed).toBe(false);

    const goodReferer = validateMutationOrigin({
      method: "PATCH",
      requestHost: "toko.example.com",
      requestProtocol: "https:",
      originHeader: null,
      refererHeader: "https://toko.example.com/settings",
      secFetchSiteHeader: "same-origin",
      isProduction: true,
    });
    expect(goodReferer.allowed).toBe(true);
  });

  it("respects X-Forwarded-Host and X-Forwarded-Proto only when trustProxy is true", () => {
    const untrusted = validateMutationOrigin({
      method: "POST",
      requestHost: "internal:3000",
      requestProtocol: "http:",
      originHeader: "https://toko.example.com",
      refererHeader: null,
      secFetchSiteHeader: "same-origin",
      forwardedHostHeader: "toko.example.com",
      forwardedProtoHeader: "https",
      trustProxy: false,
      isProduction: true,
    });
    expect(untrusted.allowed).toBe(false);

    const trusted = validateMutationOrigin({
      method: "POST",
      requestHost: "internal:3000",
      requestProtocol: "http:",
      originHeader: "https://toko.example.com",
      refererHeader: null,
      secFetchSiteHeader: "same-origin",
      forwardedHostHeader: "toko.example.com",
      forwardedProtoHeader: "https",
      trustProxy: true,
      isProduction: true,
    });
    expect(trusted.allowed).toBe(true);
  });

  it("rejects protocol downgrade in production", () => {
    const res = validateMutationOrigin({
      method: "POST",
      requestHost: "toko.example.com",
      requestProtocol: "https:",
      originHeader: "http://toko.example.com",
      refererHeader: null,
      secFetchSiteHeader: "same-origin",
      isProduction: true,
    });
    expect(res.allowed).toBe(false);
  });
});

describe("Middleware Protected Route Coverage", () => {
  it("protects /inventory and matches /api/:path* and /inventory/:path*", () => {
    expect(PROTECTED_DASHBOARD_PREFIXES).toContain("/inventory");
    expect(middlewareConfig.matcher).toContain("/inventory/:path*");
    expect(middlewareConfig.matcher).toContain("/api/:path*");
  });
});
