import { NextResponse, type NextRequest } from "next/server";

// Optimistic redirect only. Real authorization happens in every /api/vendor/* handler.
export function proxy(req: NextRequest) {
  const hasSession = req.cookies.has("fo004_vendor");
  if (!hasSession && req.nextUrl.pathname !== "/vendor/login") {
    const url = req.nextUrl.clone();
    url.pathname = "/vendor/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/vendor", "/vendor/:path*"] };
