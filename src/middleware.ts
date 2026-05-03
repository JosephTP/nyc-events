import { NextRequest, NextResponse } from "next/server";

// Basic-auth gate for /admin/* routes. The admin UI is the escape hatch for
// venue dedup mistakes — it should be locked down. Credentials live in
// ADMIN_USERNAME / ADMIN_PASSWORD env vars; if either is unset, the routes
// 503 to avoid accidental open access.

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};

export function middleware(req: NextRequest) {
  const user = process.env.ADMIN_USERNAME;
  const pass = process.env.ADMIN_PASSWORD;

  if (!user || !pass) {
    return new NextResponse("Admin disabled (set ADMIN_USERNAME / ADMIN_PASSWORD)", {
      status: 503,
    });
  }

  const auth = req.headers.get("authorization");
  if (auth) {
    const [scheme, encoded] = auth.split(" ");
    if (scheme === "Basic" && encoded) {
      try {
        const decoded = Buffer.from(encoded, "base64").toString("utf8");
        const idx = decoded.indexOf(":");
        const u = decoded.slice(0, idx);
        const p = decoded.slice(idx + 1);
        if (u === user && p === pass) return NextResponse.next();
      } catch {
        // fall through to challenge
      }
    }
  }

  return new NextResponse("Auth required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="nyc-events admin"' },
  });
}
