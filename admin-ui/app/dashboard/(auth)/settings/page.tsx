"use client";

import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BusinessRulesCard } from "@/components/business-rules-card";
import { ModelCard } from "@/components/model-card";
import { UsageLimitsCard } from "@/components/usage-limits-card";
import { ErrorNote, PageHeader } from "@/components/page-header";
import { api, jsonBody, useApi } from "@/lib/api";
import type { AssistantSettings } from "@/lib/types";

const LANGS = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "ar", label: "العربية" }
] as const;

export default function SettingsPage() {
  const { data, error } = useApi<AssistantSettings>("/settings");
  return (
    <>
      <PageHeader title="Settings" description="How the assistant presents itself on the website, and which AI model answers." />
      <ErrorNote message={error} />
      {data ? <SettingsForm initial={data} /> : !error && <p className="text-muted-foreground text-sm">Loading…</p>}
    </>
  );
}

function SettingsForm({ initial }: { initial: AssistantSettings }) {
  const [form, setForm] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const set = <K extends keyof AssistantSettings>(key: K, value: AssistantSettings[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const saved = await api<AssistantSettings>("/settings", {
        method: "PUT",
        ...jsonBody({
          ...form,
          contact_url: form.contact_url || null,
          suggestions: Object.fromEntries(
            Object.entries(form.suggestions).map(([lang, list]) => [lang, list.map((q) => q.trim()).filter(Boolean)])
          )
        })
      });
      setForm(saved);
      toast.success("Settings saved. The widget uses them for new conversations.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const [chatUrl, setChatUrl] = React.useState<{ url: string; configured: boolean } | null>(null);
  React.useEffect(() => {
    fetch("/api/chat-url", { cache: "no-store" })
      .then((r) => r.json())
      .then(setChatUrl)
      .catch(() => setChatUrl({ url: "http://localhost:3001", configured: false }));
  }, []);
  const chatHost = chatUrl?.url ?? "…";

  return (
    <form onSubmit={save} className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Identity</CardTitle>
          <CardDescription>Who the assistant speaks for, and how the chat widget looks.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="org">Organization name</Label>
            <Input
              id="org"
              value={form.organization_name}
              maxLength={80}
              placeholder="e.g. Boulangerie Dupont"
              onChange={(e) => set("organization_name", e.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              How the assistant names the company it works for. Empty: the website&apos;s address.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="name">Assistant name</Label>
            <Input id="name" value={form.assistant_name} maxLength={60} required onChange={(e) => set("assistant_name", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="color">Main color</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick a color"
                value={form.color}
                onChange={(e) => set("color", e.target.value)}
                className="h-9 w-12 cursor-pointer rounded border bg-transparent"
              />
              <Input id="color" value={form.color} pattern="^#[0-9a-fA-F]{6}$" className="w-32 font-mono" onChange={(e) => set("color", e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="contact">Contact page URL (optional)</Label>
            <Input
              id="contact"
              type="url"
              placeholder="https://www.example.com/contact"
              value={form.contact_url ?? ""}
              onChange={(e) => set("contact_url", e.target.value || null)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Greeting</CardTitle>
          <CardDescription>
            First message visitors see, and up to 4 example questions (one per line), in the language of the page.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {LANGS.map(({ code, label }) => (
            <div key={code} className="space-y-2">
              <Label htmlFor={`greeting-${code}`}>{label}</Label>
              <Textarea
                id={`greeting-${code}`}
                dir={code === "ar" ? "rtl" : "ltr"}
                rows={2}
                maxLength={500}
                value={form.greeting[code]}
                onChange={(e) => set("greeting", { ...form.greeting, [code]: e.target.value })}
              />
              <Textarea
                aria-label={`Example questions (${label})`}
                dir={code === "ar" ? "rtl" : "ltr"}
                rows={2}
                placeholder="Example questions, one per line"
                value={form.suggestions[code].join("\n")}
                onChange={(e) =>
                  set("suggestions", { ...form.suggestions, [code]: e.target.value.split("\n").slice(0, 4) })
                }
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <BusinessRulesCard
        value={form.business_rules}
        organizationName={form.organization_name}
        onChange={(value) => set("business_rules", value)}
      />

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Extra instructions</CardTitle>
          <CardDescription>
            Added to the assistant&apos;s rules: tone, topics to avoid, what to recommend. They can&apos;t override the
            core rules (answer only from your documents and website, cite sources, no invented facts).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            rows={5}
            maxLength={2000}
            placeholder="e.g. Use a warm, professional tone. Always suggest the free 30-minute consultation for consulting questions."
            value={form.extra_instructions}
            onChange={(e) => set("extra_instructions", e.target.value)}
          />
          <p className="text-muted-foreground mt-1 text-end text-xs">{form.extra_instructions.length} / 2000</p>
        </CardContent>
      </Card>

      <ModelCard value={form.chat_model} onChange={(value) => set("chat_model", value)} />

      <UsageLimitsCard value={form.usage_limits} onChange={(value) => set("usage_limits", value)} />

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Add the assistant to the website</CardTitle>
          <CardDescription>
            Paste this tag before &lt;/body&gt; on every page of the website.
            {chatUrl && !chatUrl.configured && (
              <>
                {" "}
                The address is a guess: set <code>CHAT_PUBLIC_URL</code> (the chat app&apos;s public address) on the
                server to be sure.
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="bg-muted overflow-x-auto rounded-lg p-4 text-xs">
            {`<script src="${chatHost}/embed.js" defer data-position="right"></script>`}
          </pre>
        </CardContent>
      </Card>

      <div className="flex justify-end lg:col-span-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </form>
  );
}
