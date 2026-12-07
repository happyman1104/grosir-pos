export const PROTECTED_DASHBOARD_PREFIXES = [
  "/dashboard",
  "/products",
  "/inventory",
  "/transfers",
  "/suppliers",
  "/purchases",
  "/customers",
  "/devices",
  "/pos",
  "/orders",
  "/chat",
  "/shifts",
  "/reports",
  "/promos",
  "/audit-logs",
  "/settings",
] as const;

export const MUTATION_HTTP_METHODS = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

/**
 * Endpoint server-to-server (webhook pembayaran / cron terjadwal) tidak memakai cookie sesi browser
 * melainkan verifikasi tanda tangan kriptografi (SHA-512) atau header CRON_SECRET,
 * sehingga dikecualikan dari pengecekan Origin browser.
 */
export function isCsrfWebhookBypassPath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/webhooks/") || pathname.startsWith("/api/cron/")
  );
}

export interface CsrfOriginCheckInput {
  method: string;
  requestHost: string;
  requestProtocol: string; // e.g. "http:" or "https:"
  originHeader: string | null;
  refererHeader: string | null;
  secFetchSiteHeader: string | null;
  forwardedHostHeader?: string | null;
  forwardedProtoHeader?: string | null;
  trustProxy?: boolean;
  isProduction?: boolean;
}

export interface CsrfOriginCheckResult {
  allowed: boolean;
  reason?: string;
}

function normalizeHost(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.split(",")[0].trim().toLowerCase();
}

function normalizeProto(raw: string | null | undefined): string {
  if (!raw) return "";
  const first = raw.split(",")[0].trim().toLowerCase();
  if (!first) return "";
  return first.endsWith(":") ? first : `${first}:`;
}

/**
 * Validasi berlapis anti-CSRF (Origin / Referer / Sec-Fetch-Site)
 * untuk seluruh permintaan mutasi (POST, PUT, PATCH, DELETE) ke API.
 */
export function validateMutationOrigin(
  input: CsrfOriginCheckInput,
): CsrfOriginCheckResult {
  const method = input.method.toUpperCase();
  if (!MUTATION_HTTP_METHODS.has(method)) {
    return { allowed: true };
  }

  // Tolak permintaan lintas situs yang dilaporkan langsung oleh browser modern
  const fetchSite = input.secFetchSiteHeader?.trim().toLowerCase() ?? "";
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return {
      allowed: false,
      reason: `Sec-Fetch-Site "${fetchSite}" tidak diizinkan untuk permintaan mutasi.`,
    };
  }

  const trustProxy = Boolean(input.trustProxy);
  const expectedHost =
    (trustProxy ? normalizeHost(input.forwardedHostHeader) : "") ||
    normalizeHost(input.requestHost);
  const expectedProto =
    (trustProxy ? normalizeProto(input.forwardedProtoHeader) : "") ||
    normalizeProto(input.requestProtocol);

  if (!expectedHost) {
    return {
      allowed: false,
      reason: "Header Host tujuan tidak valid.",
    };
  }

  const originRaw = input.originHeader?.trim() ?? "";
  if (originRaw) {
    if (originRaw.toLowerCase() === "null") {
      return {
        allowed: false,
        reason: 'Header Origin "null" ditolak.',
      };
    }

    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(originRaw);
    } catch {
      return {
        allowed: false,
        reason: "Format header Origin tidak valid.",
      };
    }

    if (parsedOrigin.host.toLowerCase() !== expectedHost) {
      return {
        allowed: false,
        reason: `Origin host (${parsedOrigin.host}) tidak cocok dengan host server (${expectedHost}).`,
      };
    }

    if (
      input.isProduction &&
      expectedProto &&
      parsedOrigin.protocol.toLowerCase() !== expectedProto
    ) {
      return {
        allowed: false,
        reason: `Protokol Origin (${parsedOrigin.protocol}) tidak cocok dengan protokol server (${expectedProto}).`,
      };
    }

    return { allowed: true };
  }

  const refererRaw = input.refererHeader?.trim() ?? "";
  if (refererRaw) {
    let parsedReferer: URL;
    try {
      parsedReferer = new URL(refererRaw);
    } catch {
      return {
        allowed: false,
        reason: "Format header Referer tidak valid.",
      };
    }

    if (parsedReferer.host.toLowerCase() !== expectedHost) {
      return {
        allowed: false,
        reason: `Referer host (${parsedReferer.host}) tidak cocok dengan host server (${expectedHost}).`,
      };
    }

    if (
      input.isProduction &&
      expectedProto &&
      parsedReferer.protocol.toLowerCase() !== expectedProto
    ) {
      return {
        allowed: false,
        reason: `Protokol Referer (${parsedReferer.protocol}) tidak cocok dengan protokol server (${expectedProto}).`,
      };
    }

    return { allowed: true };
  }

  // Tanpa Origin, tanpa Referer, dan bukan cross-site (misal non-browser API client / health tool)
  return { allowed: true };
}
