import type { NextConfig } from "next"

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
      // /embed's frame-ancestors comes from FRAME_ANCESTORS at runtime (proxy.ts)
      { source: "/embed", headers: common },
    ]
  },
}

export default nextConfig
