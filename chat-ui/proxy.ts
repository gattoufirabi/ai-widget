import { NextResponse } from "next/server"

// Which websites may show the chat (/embed) in an iframe: CSP frame-ancestors from FRAME_ANCESTORS
// (space-separated). Read on every request: headers in next.config.ts are fixed at build time, so the Docker
// image would ignore the variable. Default: only this app's own pages (the home page loads the widget).
export function proxy() {
  const response = NextResponse.next()
  response.headers.set("Content-Security-Policy", `frame-ancestors ${frameAncestors(process.env.FRAME_ANCESTORS)}`)
  return response
}

export const config = { matcher: "/embed" }

/** "https://www.example.com/ 'self'" → "https://www.example.com 'self'": a CSP source is an origin, so a
 * pasted URL loses its path. Keywords ('self', 'none') and wildcards (https://*.example.com) stay as given. */
export function frameAncestors(value: string | undefined): string {
  const sources = (value ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((source) => {
      if (!/^https?:\/\//i.test(source)) return source
      try {
        return new URL(source).origin
      } catch {
        return source // e.g. a wildcard host, which URL can't parse
      }
    })
  return sources.length ? sources.join(" ") : "'self'"
}
