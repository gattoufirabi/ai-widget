"use client";

import * as React from "react";
import { SparklesIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { api, jsonBody } from "@/lib/api";
import type { RuleDraft } from "@/lib/types";

const MAX_CHARS = 3000;

/** Business rules, with an AI draft written from the indexed website and PDFs. The draft is only applied to
 * the field when the manager chooses to, and saved with the other settings. */
export function BusinessRulesCard({
  value,
  organizationName,
  onChange
}: {
  value: string;
  organizationName: string;
  onChange: (value: string) => void;
}) {
  const [drafting, setDrafting] = React.useState(false);
  const [draft, setDraft] = React.useState<RuleDraft | null>(null);
  const combined = value.trim() ? `${value.trim()}\n${draft?.rules ?? ""}` : (draft?.rules ?? "");

  async function generate() {
    setDrafting(true);
    try {
      setDraft(
        await api<RuleDraft>("/settings/draft-rules", {
          method: "POST",
          ...jsonBody({ organization_name: organizationName })
        })
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The draft failed");
    } finally {
      setDrafting(false);
    }
  }

  function apply(rules: string) {
    onChange(rules);
    setDraft(null);
    toast.success("Draft copied into the rules. Review it, then save the settings.");
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Business rules</CardTitle>
            <CardDescription>
              Rules specific to your business, one per line, followed as strictly as the core rules. For example:
              &quot;Never quote a price for custom orders: suggest the contact form.&quot;
            </CardDescription>
          </div>
          <Button type="button" variant="outline" disabled={drafting} onClick={generate}>
            <SparklesIcon />
            {drafting ? "Reading your website…" : "Draft with AI"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea
          rows={Math.min(14, Math.max(4, value.split("\n").length + 1))}
          maxLength={MAX_CHARS}
          placeholder="One rule per line"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <p className="text-muted-foreground text-end text-xs">
          {value.length} / {MAX_CHARS}
        </p>

        {drafting && (
          <p className="text-muted-foreground text-sm">
            The AI model is reading your website pages and documents. This takes up to a minute.
          </p>
        )}

        {draft && (
          <div className="space-y-3 rounded-lg border border-dashed p-4">
            <p className="text-sm">
              <strong>Draft</strong> by {draft.model} from {draft.pages} website{" "}
              {draft.pages === 1 ? "entry" : "entries"} and {draft.documents}{" "}
              {draft.documents === 1 ? "document" : "documents"}. Check every rule before using it: the assistant follows
              them strictly, and the AI can misread your content.
            </p>
            <pre className="bg-muted max-h-80 overflow-y-auto rounded-md p-3 text-sm whitespace-pre-wrap">{draft.rules}</pre>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => apply(draft.rules)}>
                {value.trim() ? "Replace my rules" : "Use these rules"}
              </Button>
              {value.trim() && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={combined.length > MAX_CHARS}
                  title={combined.length > MAX_CHARS ? `Together they exceed ${MAX_CHARS} characters` : undefined}
                  onClick={() => apply(combined)}
                >
                  Add to my rules
                </Button>
              )}
              <Button type="button" variant="ghost" disabled={drafting} onClick={generate}>
                Try again
              </Button>
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Discard
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
