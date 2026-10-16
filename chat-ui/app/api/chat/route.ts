import { BACKEND_URL, clientIp } from "@/lib/backend"

const MAX_BODY_BYTES = 64_000

// Proxies the visitor's question to the backend and streams the SSE answer back unchanged.
export async function POST(request: Request) {
  const body = await request.text()
  if (body.length > MAX_BODY_BYTES) {
    return Response.json({ detail: "Request too large" }, { status: 413 })
  }

  let upstream: Response
  try {
    upstream = await fetch(`${BACKEND_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": clientIp(request.headers) },
      body,
      signal: request.signal, // visitor closes the chat → stop generating
      cache: "no-store",
    })
  } catch {
    return Response.json({ detail: "Assistant unavailable" }, { status: 503 })
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      ...(upstream.headers.get("retry-after") ? { "Retry-After": upstream.headers.get("retry-after")! } : {}),
    },
  })
}
