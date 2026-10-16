"use client";

import * as React from "react";
import { toast } from "sonner";
import { ExternalLinkIcon, RefreshCwIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorNote, PageHeader } from "@/components/page-header";
import { api, formatDate, useApi } from "@/lib/api";
import type { CrawlResult, SiteIndex } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function WebsitePage() {
  const { data, error, loading, reload } = useApi<SiteIndex>("/site");
  const [crawling, setCrawling] = React.useState(false);
  const [filter, setFilter] = React.useState("");

  async function crawl() {
    setCrawling(true);
    try {
      const r = await api<CrawlResult>("/site/crawl", { method: "POST" });
      if (r.pages === 0) toast.error(`Could not crawl the website: ${r.errors[0] ?? "no pages found"}`);
      else
        toast.success(
          `${r.pages} pages crawled: ${r.added} new or changed, ${r.unchanged} unchanged, ${r.removed} removed` +
            (r.errors.length ? ` (${r.errors.length} errors)` : "")
        );
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Crawl failed");
    } finally {
      setCrawling(false);
    }
  }

  const entries = (data?.entries ?? []).filter((e) =>
    `${e.url} ${e.title} ${e.section}`.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <>
      <PageHeader
        title="Website"
        description={
          <>
            Pages and sections of <span className="text-foreground font-medium">{data?.site_url ?? "the website"}</span>{" "}
            the assistant can link visitors to. Last crawl: {formatDate(data?.last_crawl)}.
          </>
        }>
        <Button onClick={crawl} disabled={crawling || data?.crawling}>
          <RefreshCwIcon className={cn((crawling || data?.crawling) && "animate-spin")} />
          {crawling ? "Crawling…" : "Crawl now"}
        </Button>
      </PageHeader>
      <ErrorNote message={error} />

      <Input
        placeholder="Filter pages…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="mb-4 max-w-sm"
        aria-label="Filter pages"
      />

      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Link</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Title / section</TableHead>
                <TableHead className="pe-4">Crawled</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground py-8 text-center">
                    Loading…
                  </TableCell>
                </TableRow>
              )}
              {!loading && entries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground py-8 text-center">
                    {data?.entries.length ? "No page matches the filter." : "Not crawled yet. Click “Crawl now”."}
                  </TableCell>
                </TableRow>
              )}
              {entries.map((e) => (
                <TableRow key={e.url}>
                  <TableCell className="max-w-96 ps-4">
                    <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 truncate hover:underline">
                      <span className="truncate">{e.url.replace(/^https?:\/\//, "")}</span>
                      <ExternalLinkIcon className="size-3 shrink-0" />
                    </a>
                  </TableCell>
                  <TableCell>
                    <Badge variant={e.kind === "page" ? "secondary" : "outline"}>{e.kind}</Badge>
                  </TableCell>
                  <TableCell className="max-w-96 truncate">{e.section || e.title}</TableCell>
                  <TableCell className="text-muted-foreground pe-4">{formatDate(e.crawled_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
