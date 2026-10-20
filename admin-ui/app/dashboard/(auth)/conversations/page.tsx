"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ErrorNote, PageHeader } from "@/components/page-header";
import { formatDate, useApi } from "@/lib/api";
import type { Conversation } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

function StatusBadge({ c }: { c: Conversation }) {
  if (c.status === "error") return <Badge variant="destructive">Error</Badge>;
  if (c.status === "aborted") return <Badge variant="outline">Interrupted</Badge>;
  if (c.status === "limited") return <Badge variant="outline">Limit reached</Badge>;
  return c.grounded ? <Badge variant="success">Answered</Badge> : <Badge variant="warning">Unanswered</Badge>;
}

function ConversationsView() {
  const params = useSearchParams();
  const [query, setQuery] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [unanswered, setUnanswered] = React.useState(params.get("unanswered") === "1");
  const [page, setPage] = React.useState(0);
  const [open, setOpen] = React.useState<number | null>(null);

  React.useEffect(() => {
    const id = setTimeout(() => {
      setDebounced(query);
      setPage(0);
    }, 300);
    return () => clearTimeout(id);
  }, [query]);

  const search = new URLSearchParams({
    q: debounced,
    unanswered: String(unanswered),
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE)
  });
  const { data, error, loading } = useApi<{ items: Conversation[]; total: number }>(`/conversations?${search}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title="Conversations"
        description="What visitors asked and how the assistant answered. Anonymous: no IP addresses or names are stored."
      />
      <ErrorNote message={error} />

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <Input
          placeholder="Search questions and answers…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="max-w-sm"
          aria-label="Search conversations"
        />
        <div className="flex items-center gap-2">
          <Switch
            id="unanswered"
            checked={unanswered}
            onCheckedChange={(v) => {
              setUnanswered(v);
              setPage(0);
            }}
          />
          <Label htmlFor="unanswered">Unanswered only</Label>
        </div>
        <span className="text-muted-foreground ms-auto text-sm">{data ? `${data.total} question(s)` : ""}</span>
      </div>

      <Card className="py-0">
        <CardContent className="divide-y px-0">
          {loading && <p className="text-muted-foreground p-6 text-center text-sm">Loading…</p>}
          {!loading && data?.items.length === 0 && (
            <p className="text-muted-foreground p-6 text-center text-sm">No conversations match.</p>
          )}
          {data?.items.map((c) => {
            const expanded = open === c.id;
            return (
              <div key={c.id}>
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : c.id)}
                  aria-expanded={expanded}
                  className="hover:bg-muted/50 flex w-full items-start gap-3 px-4 py-3 text-start">
                  <ChevronDownIcon
                    className={cn("text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform", !expanded && "-rotate-90")}
                  />
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="truncate text-sm font-medium">
                      {c.question}
                    </p>
                    <p dir="auto" className="text-muted-foreground truncate text-xs">
                      {c.answer || "—"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusBadge c={c} />
                    <span className="text-muted-foreground text-xs">{formatDate(c.created_at)}</span>
                    {c.model && (
                      <span className="text-muted-foreground max-w-48 truncate font-mono text-[11px]" title="Model that answered">
                        {c.model}
                      </span>
                    )}
                  </div>
                </button>
                {expanded && (
                  <div className="bg-muted/30 space-y-3 px-11 py-4 text-sm">
                    <p dir="auto" className="whitespace-pre-wrap">
                      {c.answer || <span className="text-muted-foreground">No answer.</span>}
                    </p>
                    {c.sources.length > 0 && (
                      <div>
                        <p className="text-muted-foreground mb-1 text-xs font-semibold uppercase">Sources found</p>
                        <ul className="space-y-1 text-xs">
                          {c.sources.map((s) => (
                            <li key={s.id} className={cn(!c.cited.includes(s.id) && "text-muted-foreground")}>
                              [{s.id}] {s.kind === "page" ? s.url : `${s.filename} p.${s.page}`} · score {s.score}
                              {c.cited.includes(s.id) && " · cited"}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <p className="text-muted-foreground text-xs">
                      {c.page_url && <>Page: {c.page_url} · </>}
                      {c.lang && <>Language: {c.lang} · </>}
                      {c.first_token_ms != null && <>First word {(c.first_token_ms / 1000).toFixed(1)} s · </>}
                      {c.latency_ms != null && <>Total {(c.latency_ms / 1000).toFixed(1)} s</>}
                      {c.prompt_tokens != null && (
                        <>
                          {" "}
                          · Tokens: {c.prompt_tokens.toLocaleString()} in, {(c.completion_tokens ?? 0).toLocaleString()} out
                        </>
                      )}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="mt-4 flex items-center justify-end gap-2">
        <span className="text-muted-foreground text-sm">
          Page {page + 1} of {pages}
        </span>
        <Button variant="outline" size="icon" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">
          <ChevronLeftIcon />
        </Button>
        <Button variant="outline" size="icon" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} aria-label="Next page">
          <ChevronRightIcon />
        </Button>
      </div>
    </>
  );
}

export default function ConversationsPage() {
  return (
    <React.Suspense>
      <ConversationsView />
    </React.Suspense>
  );
}
