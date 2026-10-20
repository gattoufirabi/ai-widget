"use client";

import Link from "next/link";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorNote, PageHeader } from "@/components/page-header";
import { formatDate, useApi } from "@/lib/api";
import type { ModelUsage, Stats } from "@/lib/types";

const chartConfig = {
  answered: { label: "Answered", color: "var(--chart-1)" },
  unanswered: { label: "Unanswered", color: "var(--chart-3)" }
} satisfies ChartConfig;

const tokenChartConfig = {
  prompt_tokens: { label: "Input", color: "var(--chart-1)" },
  completion_tokens: { label: "Output", color: "var(--chart-2)" }
} satisfies ChartConfig;

const PERIODS = [
  { days: 1, label: "24 h" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" }
];

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">{value}</CardTitle>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </CardHeader>
    </Card>
  );
}

const n = (v: number) => v.toLocaleString();
/** 1234567 -> "1.2M": for large token counts in the stat cards. */
const compact = (v: number) => v.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 1 });

/** Token counts only: multiply by the provider's current price list to estimate API costs. */
function UsageByModel({ rows }: { rows: ModelUsage[] }) {
  const totals = rows.reduce(
    (acc, r) => ({ q: acc.q + r.questions, p: acc.p + r.prompt_tokens, c: acc.c + r.completion_tokens }),
    { q: 0, p: 0, c: 0 }
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Usage by model</CardTitle>
        <CardDescription>
          Tokens sent to (input) and written by (output) each model. Multiply by the provider&apos;s prices to
          estimate API costs; local models have no per-token cost.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">No questions yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Model</TableHead>
                <TableHead className="text-end">Questions</TableHead>
                <TableHead className="text-end">Input tokens</TableHead>
                <TableHead className="text-end">Output tokens</TableHead>
                <TableHead className="text-end">Avg. per question</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.model ?? "unknown"}>
                  <TableCell className="font-mono text-xs">
                    {r.model ?? <span className="text-muted-foreground font-sans">Not recorded (older answers)</span>}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{n(r.questions)}</TableCell>
                  <TableCell className="text-end tabular-nums">{n(r.prompt_tokens)}</TableCell>
                  <TableCell className="text-end tabular-nums">{n(r.completion_tokens)}</TableCell>
                  <TableCell className="text-muted-foreground text-end tabular-nums">
                    {r.model ? `${n(Math.round(r.prompt_tokens / r.questions))} + ${n(Math.round(r.completion_tokens / r.questions))}` : "—"}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length > 1 && (
                <TableRow className="font-medium">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-end tabular-nums">{n(totals.q)}</TableCell>
                  <TableCell className="text-end tabular-nums">{n(totals.p)}</TableCell>
                  <TableCell className="text-end tabular-nums">{n(totals.c)}</TableCell>
                  <TableCell />
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** Today's and this month's tokens against the limits set in Settings (always UTC day / month). */
function TokenLimits({ limits }: { limits: Stats["limits"] }) {
  const rows = [
    { label: "Today", ...limits.today },
    { label: "This month", ...limits.month }
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Token limits</CardTitle>
        <CardDescription>
          Whole website, input + output tokens.{" "}
          {limits.visitor_daily_tokens ? `Each visitor: ${n(limits.visitor_daily_tokens)} tokens per day. ` : ""}
          <Link href="/dashboard/settings" className="text-primary underline">
            Change the limits in Settings
          </Link>
          .
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        {rows.map((r) => {
          const pct = r.limit ? Math.min(100, Math.round((r.used / r.limit) * 100)) : null;
          return (
            <div key={r.label} className="space-y-2">
              <div className="flex items-baseline justify-between text-sm">
                <span>{r.label}</span>
                <span className="tabular-nums">
                  {n(r.used)} {r.limit ? `/ ${n(r.limit)}` : <span className="text-muted-foreground">(no limit)</span>}
                </span>
              </div>
              {pct !== null && (
                <div className="bg-muted h-2 overflow-hidden rounded-full" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${r.label}: ${pct}% of the limit`}>
                  <div className={pct >= 100 ? "bg-destructive h-full" : pct >= 80 ? "h-full bg-orange-500" : "bg-primary h-full"} style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export default function OverviewPage() {
  const [days, setDays] = React.useState(30);
  const { data, error, loading } = useApi<Stats>(`/stats?days=${days}`);
  const t = data?.totals;
  const period = days === 1 ? "last 24 hours" : `last ${days} days`;

  return (
    <>
      <PageHeader title="Overview" description={`Conversations with the website assistant, ${period}.`}>
        {PERIODS.map((p) => (
          <Button key={p.days} size="sm" variant={p.days === days ? "default" : "outline"} onClick={() => setDays(p.days)}>
            {p.label}
          </Button>
        ))}
      </PageHeader>
      <ErrorNote message={error} />

      {loading || !data ? (
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Questions" value={t!.questions} hint={`${t!.sessions} conversations`} />
            <Stat
              label="Answered from your content"
              value={t!.answer_rate == null ? "—" : `${Math.round(t!.answer_rate * 100)}%`}
              hint={`${t!.unanswered} unanswered, ${t!.errors} errors`}
            />
            <Stat
              label="Time to first word"
              value={t!.avg_first_token_ms == null ? "—" : `${(t!.avg_first_token_ms / 1000).toFixed(1)} s`}
              hint={t!.avg_latency_ms == null ? undefined : `Full answer: ${(t!.avg_latency_ms / 1000).toFixed(1)} s`}
            />
            <Stat
              label="Knowledge"
              value={data.index.documents}
              hint={`documents (${data.index.document_chunks} passages) · ${data.index.site_entries} website entries`}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Tokens"
              value={compact(t!.prompt_tokens + t!.completion_tokens)}
              hint={`${n(t!.prompt_tokens + t!.completion_tokens)} input + output, all models`}
            />
            <Stat label="Input tokens" value={compact(t!.prompt_tokens)} hint="Sent to the model: rules, sources, history, question" />
            <Stat label="Output tokens" value={compact(t!.completion_tokens)} hint="Written by the model: the answers" />
            <Stat
              label="Tokens per conversation"
              value={
                t!.avg_prompt_tokens_per_session == null
                  ? "—"
                  : compact(t!.avg_prompt_tokens_per_session + (t!.avg_completion_tokens_per_session ?? 0))
              }
              hint={
                t!.avg_prompt_tokens_per_session == null
                  ? "Average, once a model reports its usage"
                  : `Average: ${n(t!.avg_prompt_tokens_per_session)} input + ${n(t!.avg_completion_tokens_per_session ?? 0)} output`
              }
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Questions per day</CardTitle>
                <CardDescription>Answered = the assistant cited at least one document or page.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.per_day.length === 0 ? (
                  <p className="text-muted-foreground py-12 text-center text-sm">No questions yet.</p>
                ) : (
                  <ChartContainer config={chartConfig} className="h-64 w-full">
                    <BarChart data={data.per_day.map((d) => ({ ...d, answered: d.answered ?? 0, unanswered: d.unanswered ?? 0 }))}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} tickFormatter={(d: string) => d.slice(5)} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={30} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ChartLegend content={<ChartLegendContent />} />
                      <Bar dataKey="answered" stackId="a" fill="var(--color-answered)" radius={[0, 0, 4, 4]} />
                      <Bar dataKey="unanswered" stackId="a" fill="var(--color-unanswered)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recently unanswered</CardTitle>
                <CardDescription>Questions your documents don&apos;t cover yet: consider adding a PDF.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.recent_unanswered.length === 0 ? (
                  <p className="text-muted-foreground text-sm">Nothing unanswered. 🎉</p>
                ) : (
                  <ul className="space-y-3">
                    {data.recent_unanswered.map((q, i) => (
                      <li key={i} className="text-sm">
                        <p dir="auto" className="line-clamp-2">{q.question}</p>
                        <p className="text-muted-foreground text-xs">{formatDate(q.created_at)}</p>
                      </li>
                    ))}
                  </ul>
                )}
                <Link href="/dashboard/conversations?unanswered=1" className="text-primary mt-4 inline-block text-sm underline">
                  See all unanswered questions
                </Link>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Tokens per day</CardTitle>
              <CardDescription>Input (sent to the model) and output (written by it), all models.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.per_day.every((d) => !d.prompt_tokens && !d.completion_tokens) ? (
                <p className="text-muted-foreground py-12 text-center text-sm">No token usage recorded yet.</p>
              ) : (
                <ChartContainer config={tokenChartConfig} className="h-64 w-full">
                  <BarChart data={data.per_day}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} tickFormatter={(d: string) => d.slice(5)} />
                    <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={compact} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar dataKey="prompt_tokens" stackId="t" fill="var(--color-prompt_tokens)" radius={[0, 0, 4, 4]} />
                    <Bar dataKey="completion_tokens" stackId="t" fill="var(--color-completion_tokens)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          <TokenLimits limits={data.limits} />

          <UsageByModel rows={data.per_model} />

          <p className="text-muted-foreground text-xs">
            Models: <Badge variant="outline">{data.models.chat}</Badge> answers,{" "}
            <Badge variant="outline">{data.models.embed}</Badge> search.
            {data.models.chat.startsWith("local:") ? " Running locally." : " Answers come from a public AI API."}
          </p>
        </div>
      )}
    </>
  );
}
