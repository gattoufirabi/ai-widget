"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { Badge } from "@/components/ui/badge";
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
          Tokens sent to (prompt) and written by (completion) each model. Multiply by the provider&apos;s prices to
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
                <TableHead className="text-end">Prompt tokens</TableHead>
                <TableHead className="text-end">Completion tokens</TableHead>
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

export default function OverviewPage() {
  const { data, error, loading } = useApi<Stats>("/stats?days=30");
  const t = data?.totals;

  return (
    <>
      <PageHeader title="Overview" description="Last 30 days of conversations with the website assistant." />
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
