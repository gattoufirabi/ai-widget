"use client"

import * as React from "react"

import type { Source } from "@/lib/chat-api"
import { cn } from "@/lib/utils"

type Props = {
  text: string
  sources: Source[]
  onCitation: (source: Source) => void
}

/**
 * Minimal Markdown for model answers: paragraphs, bullet/numbered lists, **bold**, *italic*, `code`
 * and [n] citations. It builds React elements (never raw HTML), so model output cannot inject markup.
 * Citations that don't match a real source are dropped: the model occasionally invents a number.
 */
export function Markdown({ text, sources, onCitation }: Props) {
  const byId = React.useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources])
  const inline = (s: string, key: string) => renderInline(s, key, byId, onCitation)

  // The model sometimes writes Markdown links: keep their text, never their URL (links come only
  // from the validated `links` event). "[Contact page](https://…)" and "[Contact page][4]" → "Contact page".
  text = text
    .replace(/\[([^\]]*[^\]\d\s][^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*[^\]\d\s][^\]]*)\](?=\s?\[\d+\])/g, "$1")

  const blocks: React.ReactNode[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  const flushList = () => {
    if (!list) return
    const Tag = list.ordered ? "ol" : "ul"
    blocks.push(
      <Tag
        key={`l${blocks.length}`}
        className={cn("my-1 space-y-1 ps-5", list.ordered ? "list-decimal" : "list-disc")}
      >
        {list.items.map((item, i) => (
          <li key={i}>{inline(item, `li${blocks.length}-${i}`)}</li>
        ))}
      </Tag>
    )
    list = null
  }

  let paragraph: string[] = []
  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push(
      <p key={`p${blocks.length}`} className="my-1">
        {inline(paragraph.join(" "), `p${blocks.length}`)}
      </p>
    )
    paragraph = []
  }

  for (const raw of text.split("\n")) {
    const line = raw.trim()
    const bullet = line.match(/^[-*•]\s+(.*)$/)
    const numbered = line.match(/^\d+[.)]\s+(.*)$/)
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    if (!line) {
      flushParagraph()
      flushList()
    } else if (bullet || numbered) {
      flushParagraph()
      const ordered = Boolean(numbered)
      if (list && list.ordered !== ordered) flushList()
      list ??= { ordered, items: [] }
      list.items.push((bullet ?? numbered)![1])
    } else if (heading) {
      flushParagraph()
      flushList()
      blocks.push(
        <p key={`h${blocks.length}`} className="mt-2 mb-1 font-semibold">
          {inline(heading[1], `h${blocks.length}`)}
        </p>
      )
    } else {
      flushList()
      paragraph.push(line)
    }
  }
  flushParagraph()
  flushList()
  return <>{blocks}</>
}

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[\d+\])/g

function renderInline(
  text: string,
  key: string,
  byId: Map<number, Source>,
  onCitation: (source: Source) => void
): React.ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const k = `${key}-${i}`
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={k}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={k} className="rounded bg-black/5 px-1 dark:bg-white/10">
          {part.slice(1, -1)}
        </code>
      )
    }
    const citation = part.match(/^\[(\d+)\]$/)
    if (citation) {
      const source = byId.get(Number(citation[1]))
      if (!source) return null
      return <CitationChip key={k} source={source} onClick={() => onCitation(source)} />
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={k}>{part.slice(1, -1)}</em>
    }
    return <React.Fragment key={k}>{part}</React.Fragment>
  })
}

function CitationChip({ source, onClick }: { source: Source; onClick: () => void }) {
  const label =
    source.kind === "page"
      ? source.section || source.title
      : `${source.title}, p. ${source.page}`
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="bg-primary/10 text-primary hover:bg-primary/20 mx-0.5 inline-flex h-4 min-w-4 -translate-y-1 items-center justify-center rounded-full px-1 align-baseline text-[10px] leading-none font-semibold"
    >
      {source.id}
    </button>
  )
}
