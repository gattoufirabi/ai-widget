import { fetchConfig } from "@/lib/backend"

// Public branding for the loader script (button color). Read cross-origin by embed.js.
export async function GET() {
  return Response.json(await fetchConfig(), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" },
  })
}
