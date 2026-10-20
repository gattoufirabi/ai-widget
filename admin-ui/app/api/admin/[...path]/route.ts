// Forwards /api/admin/* to the backend's /admin/* (internal network), passing the session cookie
// both ways. The browser never talks to the backend directly. Servers (the WordPress plugin) call it
// with `Authorization: Bearer <ADMIN_API_TOKEN>` instead of a cookie; the backend checks either.
const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
const FORWARDED_REQUEST_HEADERS = ["content-type", "cookie", "accept", "authorization"];
const FORWARDED_RESPONSE_HEADERS = ["content-type", "set-cookie", "retry-after"];

async function forward(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const url = new URL(request.url);
  const target = `${BACKEND_URL}/admin/${path.map(encodeURIComponent).join("/")}${url.search}`;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) headers.set("x-forwarded-for", ip);

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      redirect: "manual"
    });
  } catch {
    return Response.json({ detail: "Backend unavailable" }, { status: 503 });
  }

  const responseHeaders = new Headers({ "Cache-Control": "no-store" });
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    if (name === "set-cookie") {
      for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append("set-cookie", cookie);
    } else {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
