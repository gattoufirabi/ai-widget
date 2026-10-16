import { NextResponse, type NextRequest } from "next/server";

// Next.js 16 request proxy (formerly middleware). A quick gate only: the backend verifies the
// signed session cookie on every /admin API call, so a forged cookie still gets nothing.
const SESSION_COOKIE = "assistant_admin"; // COOKIE_NAME in backend/app/auth.py

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const signedIn = request.cookies.has(SESSION_COOKIE);

  if (pathname === "/") {
    return NextResponse.redirect(new URL(signedIn ? "/dashboard" : "/login", request.url));
  }
  if (pathname.startsWith("/dashboard") && !signedIn) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/dashboard/:path*"]
};
