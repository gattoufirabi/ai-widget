"use client";

import * as React from "react";
import { toast } from "sonner";
import { EyeIcon, FileUpIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorNote, PageHeader } from "@/components/page-header";
import { api, formatBytes, formatDate, useApi } from "@/lib/api";
import type { DocumentRow, DocumentText, IngestResult } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function DocumentsPage() {
  const { data, error, loading, reload } = useApi<DocumentRow[]>("/documents");
  const [uploading, setUploading] = React.useState<string[]>([]);
  const [dragging, setDragging] = React.useState(false);
  const [reindexing, setReindexing] = React.useState(false);
  const [preview, setPreview] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  async function upload(files: FileList | File[]) {
    const pdfs = Array.from(files).filter((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (pdfs.length < Array.from(files).length) toast.error("Only PDF files are accepted.");
    for (const file of pdfs) {
      setUploading((u) => [...u, file.name]);
      const body = new FormData();
      body.append("file", file);
      try {
        const result = await api<IngestResult>("/documents", { method: "POST", body });
        if (result.status === "no_text") {
          toast.warning(`${file.name}: no text found (scanned PDF?). The assistant can't read it yet.`);
        } else {
          const note = result.empty_pages.length ? ` · ${result.empty_pages.length} page(s) without text` : "";
          toast.success(`${result.filename} ${result.status} (${result.chunks} passages${note})`);
        }
      } catch (err) {
        toast.error(`${file.name}: ${err instanceof Error ? err.message : "upload failed"}`);
      } finally {
        setUploading((u) => u.filter((n) => n !== file.name));
      }
    }
    reload();
  }

  async function remove(filename: string) {
    try {
      await api(`/documents/${encodeURIComponent(filename)}`, { method: "DELETE" });
      toast.success(`${filename} deleted`);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function reindex() {
    setReindexing(true);
    try {
      const results = await api<IngestResult[]>("/documents/reindex", { method: "POST" });
      const changed = results.filter((r) => r.status !== "unchanged").length;
      toast.success(changed ? `${changed} document(s) updated` : "Everything is up to date");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Re-index failed");
    } finally {
      setReindexing(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Documents"
        description="PDFs the assistant answers from. Uploading a file with the same name replaces it.">
        <Button variant="outline" onClick={reindex} disabled={reindexing}>
          <RefreshCwIcon className={cn(reindexing && "animate-spin")} />
          Re-index folder
        </Button>
        <Button onClick={() => input.current?.click()}>
          <FileUpIcon />
          Upload PDF
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) upload(e.target.files);
            e.target.value = "";
          }}
        />
      </PageHeader>
      <ErrorNote message={error} />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          upload(e.dataTransfer.files);
        }}
        className={cn(
          "text-muted-foreground mb-4 rounded-xl border-2 border-dashed px-6 py-8 text-center text-sm transition-colors",
          dragging && "border-primary bg-primary/5 text-foreground"
        )}>
        {uploading.length
          ? `Uploading and indexing ${uploading.join(", ")}… (large PDFs take a minute)`
          : "Drop PDF files here to add them to the assistant's knowledge."}
      </div>

      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Document</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-end">Pages with text</TableHead>
                <TableHead className="text-end">Passages</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Indexed</TableHead>
                <TableHead className="pe-4 text-end">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground py-8 text-center">
                    Loading…
                  </TableCell>
                </TableRow>
              )}
              {!loading && data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground py-8 text-center">
                    No documents yet. Upload a PDF to get started.
                  </TableCell>
                </TableRow>
              )}
              {data?.map((doc) => (
                <TableRow key={doc.filename}>
                  <TableCell className="max-w-80 ps-4">
                    <div className="truncate font-medium">{doc.title || doc.filename}</div>
                    <div className="text-muted-foreground truncate text-xs">{doc.filename}</div>
                  </TableCell>
                  <TableCell>
                    {doc.indexed ? (
                      <Badge variant="success">Indexed</Badge>
                    ) : (
                      <Badge variant="warning" title="No extractable text: probably a scanned PDF">
                        Not readable
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{doc.pages_with_text}</TableCell>
                  <TableCell className="text-end tabular-nums">{doc.chunks}</TableCell>
                  <TableCell className="tabular-nums">{formatBytes(doc.size_bytes)}</TableCell>
                  <TableCell>{formatDate(doc.ingested_at)}</TableCell>
                  <TableCell className="pe-4 text-end">
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={!doc.indexed}
                      onClick={() => setPreview(doc.filename)}
                      aria-label={`View extracted text of ${doc.filename}`}
                      title="View the text the assistant reads">
                      <EyeIcon />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Delete ${doc.filename}`} title="Delete">
                          <Trash2Icon />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete {doc.filename}?</AlertDialogTitle>
                          <AlertDialogDescription>
                            The file is removed from the server and the assistant will stop using it. This cannot be
                            undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => remove(doc.filename)}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <DocumentPreview filename={preview} onClose={() => setPreview(null)} />
    </>
  );
}

function DocumentPreview({ filename, onClose }: { filename: string | null; onClose: () => void }) {
  const { data, error, loading } = useApi<DocumentText>(
    filename ? `/documents/${encodeURIComponent(filename)}/text` : null
  );
  return (
    <Sheet open={filename !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{data?.title || filename}</SheetTitle>
          <SheetDescription>
            The text the assistant reads from this PDF, page by page. If it looks garbled or empty, the PDF is
            probably a scan.
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-6 px-4 pb-6">
          {loading && <p className="text-muted-foreground text-sm">Loading…</p>}
          <ErrorNote message={error} />
          {data?.pages.map((p) => (
            <section key={p.page}>
              <h3 className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">Page {p.page}</h3>
              {p.chunks.map((chunk, i) => (
                <p key={i} dir="auto" className="bg-muted mb-2 rounded-lg p-3 text-sm whitespace-pre-wrap">
                  {chunk}
                </p>
              ))}
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
