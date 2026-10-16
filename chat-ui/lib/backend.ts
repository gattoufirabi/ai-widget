// Server-side only (route handlers and server components).
import type { PublicConfig } from "@/lib/chat-api"

// The FastAPI backend. Only this Next.js server talks to it; browsers never do.
export const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000"

export const DEFAULT_CONFIG: PublicConfig = {
  assistant_name: "Assistant",
  organization_name: "",
  greeting: {
    en: "Hello! How can I help you?",
    fr: "Bonjour ! Comment puis-je vous aider ?",
    ar: "مرحبًا! كيف يمكنني مساعدتك؟",
  },
  suggestions: { en: [], fr: [], ar: [] },
  color: "#c2410c",
  contact_url: null,
}

export async function fetchConfig(): Promise<PublicConfig> {
  try {
    const resp = await fetch(`${BACKEND_URL}/config`, { cache: "no-store", signal: AbortSignal.timeout(3000) })
    if (resp.ok) return (await resp.json()) as PublicConfig
  } catch {
    // Backend down: the widget still renders and shows an error when the visitor sends a message.
  }
  return DEFAULT_CONFIG
}

/** First client IP, for the backend's per-visitor rate limit. Set by Nginx in production. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return forwarded || headers.get("x-real-ip") || "unknown"
}
