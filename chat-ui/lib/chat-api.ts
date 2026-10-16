// Client side of the backend's /chat SSE protocol (see backend/API.md).

export type DocumentSource = {
  id: number
  kind: "document"
  title: string
  score: number
  snippet: string
  filename: string
  page: number
}

export type PageSource = {
  id: number
  kind: "page"
  title: string
  score: number
  snippet: string
  url: string
  section: string
}

export type Source = DocumentSource | PageSource

export type Link = { source_id: number; title: string; page_title: string; url: string }

export type Done = { grounded: boolean; cited: number[]; latency_ms: number }

export type ChatEvent =
  | { event: "sources"; data: { sources: Source[] } }
  | { event: "token"; data: { text: string } }
  | { event: "links"; data: { links: Link[] } }
  | { event: "done"; data: Done }
  | { event: "error"; data: { message: string } }

export type PublicConfig = {
  assistant_name: string
  organization_name: string // "" = not set: texts then say "this website"
  greeting: Record<"en" | "fr" | "ar", string>
  suggestions: Record<"en" | "fr" | "ar", string[]>
  color: string
  contact_url: string | null
}

export type ChatRequest = {
  message: string
  history: { role: "user" | "assistant"; content: string }[]
  page_url?: string
  lang?: string
  session_id?: string
}

export class ChatHttpError extends Error {
  constructor(public status: number) {
    super(`chat failed: HTTP ${status}`)
  }
}

/** POST /api/chat and yield parsed SSE events as they arrive. */
export async function* streamChat(req: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const resp = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
    signal,
  })
  if (!resp.ok || !resp.body) {
    throw new ChatHttpError(resp.status)
  }

  const reader = resp.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    let end: number
    // Events are separated by a blank line.
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      const parsed = parseBlock(block)
      if (parsed) yield parsed
    }
  }
}

function parseBlock(block: string): ChatEvent | null {
  let event = ""
  let data = ""
  for (const line of block.split("\n")) {
    if (line.startsWith("event: ")) event = line.slice(7).trim()
    else if (line.startsWith("data: ")) data += line.slice(6)
  }
  if (!event || !data) return null
  try {
    return { event, data: JSON.parse(data) } as ChatEvent
  } catch {
    return null
  }
}
