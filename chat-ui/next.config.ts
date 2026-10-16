import type { NextConfig } from "next"

// Sites allowed to show the chat in an iframe (space-separated CSP sources).
// Default: only this app's own pages (the home page shows the live widget). Set it to the client's
// website origin, e.g. "https://www.example.com".
const frameAncestors = process.env.FRAME_ANCESTORS ?? "'self'"

const nextConfig: NextConfig = {
  output: "standalone", // small self-contained server for the Docker image
  poweredByHeader: false,
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ]
    return [
      {
        source: "/((?!embed).*)",
        headers: [...common, { key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
      },
      {
        source: "/embed",
        headers: [...common, { key: "Content-Security-Policy", value: `frame-ancestors ${frameAncestors}` }],
      },
    ]
  },
}

export default nextConfig
