import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./lib/jwtEdge.js";

const PUBLIC_PATHS = new Set(["/login", "/offline.html", "/manifest.webmanifest", "/sw.js"]);

const ROLE_HOME = {
  OWNER: "/owner",
  WARDEN: "/warden",
  TENANT: "/tenant",
};

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/icons") ||
    pathname.startsWith("/api/") ||
    PUBLIC_PATHS.has(pathname)
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value || null;
  const payload = await verifySessionToken(token);

  if (!payload) {
    if (pathname === "/") {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const home = ROLE_HOME[payload.role] || "/login";

  if (pathname === "/" || pathname === "/login") {
    return NextResponse.redirect(new URL(home, request.url));
  }

  if (pathname.startsWith("/owner") && payload.role !== "OWNER") {
    return NextResponse.redirect(new URL(home, request.url));
  }
  if (pathname.startsWith("/warden") && payload.role !== "WARDEN") {
    return NextResponse.redirect(new URL(home, request.url));
  }
  if (pathname.startsWith("/tenant") && payload.role !== "TENANT") {
    return NextResponse.redirect(new URL(home, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
