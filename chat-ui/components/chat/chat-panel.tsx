"use client"

import * as React from "react"
import { ArrowUpRight, FileText, RotateCcw, SendHorizontal, Sparkles, Square, X } from "lucide-react"

import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { Markdown } from "@/components/chat/markdown"
import { ChatHttpError, streamChat, type Link, type PublicConfig, type Source } from "@/lib/chat-api"
import { isRtl, t, type Lang } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const MAX_MESSAGE_CHARS = 2000
const HISTORY_MESSAGES = 12
const STORAGE_KEY = "site-assistant-chat-v1"

type Message = {
  id: string
  role: "user" | "assistant"
  content: string
  sources?: Source[]
  links?: Link[]
  cited?: number[]
  status?: "streaming" | "done" | "error"
}

type Stored = { sessionId: string; messages: Message[] }

function loadStored(): Stored {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Stored
      // A reply cut off by a page change can't resume: mark it as finished.
      parsed.messages = parsed.messages.map((m) =>
        m.status === "streaming" ? { ...m, status: m.content ? "done" : "error" } : m
      )
      return parsed
    }
  } catch {
    // Storage blocked (private mode, sandbox): start fresh, chat still works in memory.
  }
  return { sessionId: crypto.randomUUID(), messages: [] }
}

function saveStored(stored: Stored) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
  } catch {
    // ignore: persistence is a convenience
  }
}

const newId = () => Math.random().toString(36).slice(2, 10)

export function ChatPanel({
  config,
  lang,
  initialPageUrl,
}: {
  config: PublicConfig
  lang: Lang
  initialPageUrl: string | null
}) {
  const s = t(lang)
  // Client-only component (see chat-panel-client.tsx), so sessionStorage is readable on first render.
  const [initial] = React.useState(loadStored)
  const [messages, setMessages] = React.useState<Message[]>(initial.messages)
  const [sessionId, setSessionId] = React.useState(initial.sessionId)
  const [input, setInput] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [openSource, setOpenSource] = React.useState<string | null>(null)
  const embedded = window.parent !== window
  const pageUrl = React.useRef(initialPageUrl)
  const abort = React.useRef<AbortController | null>(null)
  const scroller = React.useRef<HTMLDivElement>(null)
  const textarea = React.useRef<HTMLTextAreaElement>(null)

  React.useEffect(() => {
    saveStored({ sessionId, messages })
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })
  }, [messages, sessionId])

  const postToParent = React.useCallback((message: Record<string, unknown>) => {
    if (window.parent === window) return
    let target = "*"
    try {
      if (pageUrl.current) target = new URL(pageUrl.current).origin
    } catch {
      // keep "*": the message only contains public URLs
    }
    window.parent.postMessage(message, target)
  }, [])

  // The loader script tells us when the visitor moves to another page of the site.
  React.useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== window.parent) return
      const data = event.data as { type?: string; url?: string }
      if (data?.type === "site-assistant:page" && typeof data.url === "string") pageUrl.current = data.url
      if (data?.type === "site-assistant:focus") textarea.current?.focus()
    }
    window.addEventListener("message", onMessage)
    postToParent({ type: "site-assistant:ready" })
    return () => window.removeEventListener("message", onMessage)
  }, [postToParent])

  React.useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") postToParent({ type: "site-assistant:close" })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [postToParent])

  const navigate = React.useCallback(
    (url: string) => {
      if (window.parent !== window) postToParent({ type: "site-assistant:navigate", url })
      else window.open(url, "_blank", "noopener")
    },
    [postToParent]
  )

  const updateAssistant = (id: string, patch: (m: Message) => Partial<Message>) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch(m) } : m)))

  async function send(text: string) {
    const message = text.trim()
    if (!message || busy) return
    if (message.length > MAX_MESSAGE_CHARS) return

    const history = messages
      .filter((m) => m.status !== "error" && m.content)
      .slice(-HISTORY_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content }))
    const assistantId = newId()
    setMessages((prev) => [
      ...prev,
      { id: newId(), role: "user", content: message },
      { id: assistantId, role: "assistant", content: "", status: "streaming" },
    ])
    setInput("")
    setBusy(true)
    abort.current = new AbortController()

    try {
      const events = streamChat(
        { message, history, page_url: pageUrl.current ?? undefined, lang, session_id: sessionId },
        abort.current.signal
      )
      for await (const ev of events) {
        if (ev.event === "sources") updateAssistant(assistantId, () => ({ sources: ev.data.sources }))
        else if (ev.event === "token") updateAssistant(assistantId, (m) => ({ content: m.content + ev.data.text }))
        else if (ev.event === "links") updateAssistant(assistantId, () => ({ links: ev.data.links }))
        else if (ev.event === "done") updateAssistant(assistantId, () => ({ cited: ev.data.cited, status: "done" }))
        else if (ev.event === "error") updateAssistant(assistantId, () => ({ content: s.error, status: "error" }))
      }
      updateAssistant(assistantId, (m) => (m.status === "streaming" ? { status: "done" } : {}))
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === "AbortError"
      const message = err instanceof ChatHttpError && err.status === 429 ? s.rateLimited : s.error
      updateAssistant(assistantId, (m) =>
        aborted ? { status: "done" } : { content: m.content || message, status: "error" }
      )
    } finally {
      setBusy(false)
      abort.current = null
      textarea.current?.focus()
    }
  }

  function reset() {
    abort.current?.abort()
    setMessages([])
    setOpenSource(null)
    setSessionId(crypto.randomUUID())
    textarea.current?.focus()
  }

  const greeting = config.greeting[lang] || config.greeting.en

  return (
    <div
      dir={isRtl(lang) ? "rtl" : "ltr"}
      lang={lang}
      className="bg-background text-foreground flex h-dvh flex-col"
      style={{ "--primary": config.color, "--primary-foreground": "#ffffff" } as React.CSSProperties}
    >
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <div className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-full">
          <Sparkles className="size-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold">{config.assistant_name}</h1>
          <p className="text-muted-foreground text-xs">{config.organization_name ? `AI · ${config.organization_name}` : "AI"}</p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={reset} aria-label={s.newChat} title={s.newChat}>
          <RotateCcw />
        </Button>
        {embedded && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => postToParent({ type: "site-assistant:close" })}
            aria-label={s.close}
            title={s.close}
          >
            <X />
          </Button>
        )}
      </header>

      <div
        ref={scroller}
        role="log"
        aria-live="polite"
        aria-busy={busy}
        className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
      >
        <Bubble variant="muted">
          <BubbleContent dir="auto">{greeting}</BubbleContent>
        </Bubble>

        {messages.length === 0 && (config.suggestions?.[lang]?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-2">
            {(config.suggestions?.[lang] ?? []).map((q) => (
              <Button key={q} variant="outline" size="sm" onClick={() => send(q)}>
                {q}
              </Button>
            ))}
          </div>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <Bubble key={m.id} align="end">
              <BubbleContent dir="auto" className="whitespace-pre-wrap">
                {m.content}
              </BubbleContent>
            </Bubble>
          ) : (
            <AssistantMessage
              key={m.id}
              message={m}
              lang={lang}
              openSource={openSource}
              onToggleSource={(key) => setOpenSource((cur) => (cur === key ? null : key))}
              onNavigate={navigate}
            />
          )
        )}
      </div>

      <form
        className="border-t px-3 pt-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
      >
        <div className="bg-muted/50 focus-within:ring-ring/50 flex items-end gap-2 rounded-3xl border px-3 py-2 focus-within:ring-[3px]">
          <textarea
            ref={textarea}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(input)
              }
            }}
            rows={1}
            dir="auto"
            maxLength={MAX_MESSAGE_CHARS}
            placeholder={s.placeholder}
            aria-label={s.placeholder}
            className="max-h-32 min-h-6 flex-1 resize-none bg-transparent py-1 text-sm outline-none field-sizing-content"
          />
          {busy ? (
            <Button type="button" size="icon-sm" onClick={() => abort.current?.abort()} aria-label={s.stop} title={s.stop}>
              <Square className="size-3 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon-sm" disabled={!input.trim()} aria-label={s.send} title={s.send}>
              <SendHorizontal className="rtl:-scale-x-100" />
            </Button>
          )}
        </div>
        <p className="text-muted-foreground mt-2 px-1 text-[10px] leading-snug">{s.disclaimer(config.organization_name)}</p>
      </form>
    </div>
  )
}

function AssistantMessage({
  message,
  lang,
  openSource,
  onToggleSource,
  onNavigate,
}: {
  message: Message
  lang: Lang
  openSource: string | null
  onToggleSource: (key: string) => void
  onNavigate: (url: string) => void
}) {
  const s = t(lang)
  const sources = message.sources ?? []
  const citedDocs = sources.filter((src) => src.kind === "document" && message.cited?.includes(src.id))

  return (
    <div className="flex flex-col gap-2">
      <Bubble variant={message.status === "error" ? "destructive" : "muted"} className="max-w-[92%]">
        <BubbleContent dir="auto">
          {message.content ? (
            <Markdown
              text={message.content}
              sources={sources}
              onCitation={(src) =>
                src.kind === "page" ? onNavigate(src.url) : onToggleSource(`${message.id}:${src.id}`)
              }
            />
          ) : (
            <span className="text-muted-foreground inline-flex items-center gap-2">
              <span className="flex gap-1" aria-hidden="true">
                <span className="bg-muted-foreground size-1.5 animate-bounce rounded-full [animation-delay:-0.3s]" />
                <span className="bg-muted-foreground size-1.5 animate-bounce rounded-full [animation-delay:-0.15s]" />
                <span className="bg-muted-foreground size-1.5 animate-bounce rounded-full" />
              </span>
              {s.thinking}
            </span>
          )}
        </BubbleContent>
      </Bubble>

      {message.links && message.links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {message.links.map((link) => (
            <Button
              key={link.url}
              variant="outline"
              size="sm"
              onClick={() => onNavigate(link.url)}
              title={link.page_title}
            >
              {link.title}
              <ArrowUpRight data-icon="inline-end" className="rtl:-scale-x-100" />
            </Button>
          ))}
        </div>
      )}

      {citedDocs.length > 0 && (
        <div className="text-muted-foreground flex flex-col gap-1 text-xs">
          <span className="font-medium">{s.sources}</span>
          {citedDocs.map((src) => {
            if (src.kind !== "document") return null
            const key = `${message.id}:${src.id}`
            const open = openSource === key
            return (
              <div key={key}>
                <button
                  type="button"
                  onClick={() => onToggleSource(key)}
                  aria-expanded={open}
                  className={cn("hover:text-foreground inline-flex items-center gap-1.5 text-start", open && "text-foreground")}
                >
                  <FileText className="size-3.5 shrink-0" aria-hidden="true" />
                  {/* bdi: a French/English title inside an Arabic line keeps its own direction */}
                  <span>
                    [{src.id}] <bdi>{src.title}</bdi> · {s.page} {src.page}
                  </span>
                </button>
                {open && (
                  <p dir="auto" className="bg-muted mt-1 rounded-xl px-3 py-2 leading-relaxed">
                    {src.snippet}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
