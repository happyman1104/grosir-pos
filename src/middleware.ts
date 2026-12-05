import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/cookies";
import { verifySessionToken } from "@/server/auth/jwt";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/products",
  "/customers",
  "/devices",
  "/pos",
  "/orders",
  "/shifts",
  "/reports",
  "/audit-logs",
  "/settings",
];
const AUTH_PAGES = ["/login", "/register"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  const isProtectedRoute = PROTECTED_PREFIXES.some(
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
    "/login",
    "/register",
    "/dashboard/:path*",
    "/products/:path*",
    "/customers/:path*",
    "/devices/:path*",
    "/pos/:path*",
    "/orders/:path*",
    "/shifts/:path*",
    "/reports/:path*",
    "/audit-logs/:path*",
    "/settings/:path*",
  ],
};
