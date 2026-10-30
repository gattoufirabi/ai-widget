import { connection } from "next/server";

// The chat app's public address for the embed tag on the Settings page. Read when the request arrives
// (CHAT_PUBLIC_URL in the container's environment), not at build time: one image serves every client.
// Without it, a guess from the admin panel's own address (admin.example.com → chat.example.com).
export async function GET(request: Request) {
  await connection();
  const configured = (process.env.CHAT_PUBLIC_URL ?? "").trim().replace(/\/+$/, "");
  if (configured) return Response.json({ url: configured, configured: true });

  const forwardedHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  const host = forwardedHost.split(",")[0].trim();
  const guess = host.startsWith("admin.")
    ? `${proto}://chat.${host.slice("admin.".length)}`
    : "http://localhost:3001";
  return Response.json({ url: guess, configured: false });
}
