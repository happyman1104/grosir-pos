import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/cookies";
import {
  isCsrfWebhookBypassPath,
  PROTECTED_DASHBOARD_PREFIXES,
  validateMutationOrigin,
} from "@/server/auth/csrf";
import { verifySessionToken } from "@/server/auth/jwt";

const AUTH_PAGES = ["/login", "/register"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Pertahanan berlapis anti-CSRF: validasi Origin / Referer / Sec-Fetch-Site pada mutasi API
  // (Webhook server-to-server & cron menggunakan tanda tangan SHA-512 / CRON_SECRET, bukan cookie sesi)
  if (pathname.startsWith("/api/") && !isCsrfWebhookBypassPath(pathname)) {
    const csrfCheck = validateMutationOrigin({
      method: request.method,
      requestHost: request.headers.get("host") ?? request.nextUrl.host,
      requestProtocol: request.nextUrl.protocol,
      originHeader: request.headers.get("origin"),
      refererHeader: request.headers.get("referer"),
      secFetchSiteHeader: request.headers.get("sec-fetch-site"),
      forwardedHostHeader: request.headers.get("x-forwarded-host"),
      forwardedProtoHeader: request.headers.get("x-forwarded-proto"),
      trustProxy: process.env.TRUST_PROXY === "true",
      isProduction: process.env.NODE_ENV === "production",
    });

    if (!csrfCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          code: "CSRF_ORIGIN_MISMATCH",
          message:
            "Permintaan ditolak karena asal (Origin) tidak sesuai dengan domain aplikasi.",
        },
        { status: 403 },
      );
    }

    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  const isProtectedRoute = PROTECTED_DASHBOARD_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtectedRoute && !session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (AUTH_PAGES.includes(pathname) && session) {
    // Jangan hapus cookie via GET (mencegah GET-based logout CSRF); biarkan /login?reason=expired
    // memverifikasi ke /api/auth/me di sisi klien agar hanya sesi yang benar-benar tidak valid yang dibersihkan.
    if (
      pathname === "/login" &&
      request.nextUrl.searchParams.get("reason") === "expired"
    ) {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    "/login",
    "/register",
    "/dashboard/:path*",
    "/products/:path*",
    "/inventory/:path*",
    "/transfers/:path*",
    "/suppliers/:path*",
    "/purchases/:path*",
    "/customers/:path*",
    "/devices/:path*",
    "/pos/:path*",
    "/orders/:path*",
    "/chat/:path*",
    "/shifts/:path*",
    "/reports/:path*",
    "/promos/:path*",
    "/audit-logs/:path*",
    "/settings/:path*",
  ],
};
