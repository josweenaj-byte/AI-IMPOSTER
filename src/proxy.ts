import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

/**
 * UX only: signed-out visits to /admin/* (except /admin/login) get a real HTTP redirect to the
 * login page. It is NOT the security boundary — every admin Route Handler and data path calls
 * requireAdmin() itself. Kept free of `server-only` modules on purpose (proxy bundles differently).
 */
const ADMIN_COOKIE = "ai_admin";

async function isAdmin(token: string | undefined): Promise<boolean> {
  const secret = process.env.SESSION_SECRET;
  if (!token || !secret) return false;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    return payload.role === "admin" && typeof payload.sub === "string";
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/admin/login" || pathname.startsWith("/admin/login/")) return NextResponse.next();
  if (await isAdmin(request.cookies.get(ADMIN_COOKIE)?.value)) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/admin/login";
  url.search = "";
  if (pathname !== "/admin") url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
