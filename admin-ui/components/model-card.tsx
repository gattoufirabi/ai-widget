"use client";

import * as React from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, jsonBody, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ApiProvider, ChatModelChoice, ModelOptions, ModelTest, Provider } from "@/lib/types";

const OVH_AI_ENDPOINTS = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1";

const PROVIDERS: { id: Provider; title: string; description: string; suggestions: string[] }[] = [
  {
    id: "local",
    title: "Self-hosted",
    description: "A model on this server (Ollama). Questions never leave your server; fixed monthly cost.",
    suggestions: []
  },
  {
    id: "anthropic",
    title: "Anthropic (Claude)",
    description: "Claude models through Anthropic's API. Billed per message.",
    suggestions: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]
  },
  {
    id: "openai",
    title: "OpenAI",
    description: "GPT models through OpenAI's API. Billed per message.",
    suggestions: ["gpt-6-luna", "gpt-5.4-mini", "gpt-6.1-sol"]
  },
  {
    id: "openai_compatible",
    title: "Other compatible API",
    description: "Any OpenAI-compatible API, e.g. OVHcloud AI Endpoints (open models, hosted in Europe).",
    // Chat models listed by OVHcloud AI Endpoints (GET /v1/models, October 2026). Its Qwen3Guard
    // (safety classifier) and embedding models can't answer questions.
    suggestions: ["gpt-oss-120b", "Meta-Llama-3_3-70B-Instruct", "Qwen3.6-27B", "Mistral-Small-3.2-24B-Instruct-2506"]
  }
];

const KEY_SOURCE: Record<string, string> = {
  admin: "Key saved in the admin panel",
  env: "Key set in the server's .env file"
};

type Props = {
  value: ChatModelChoice;
  onChange: (value: ChatModelChoice) => void;
};

/** "AI model" card of the settings page: which model writes the answers. Saved with the other settings. */
export function ModelCard({ value, onChange }: Props) {
  const { data: options, error, reload } = useApi<ModelOptions>("/models");
  const [test, setTest] = React.useState<ModelTest | null>(null);
  const [testing, setTesting] = React.useState(false);
  const provider = PROVIDERS.find((p) => p.id === value.provider) ?? PROVIDERS[0];
  const set = (patch: Partial<ChatModelChoice>) => {
    setTest(null);
    onChange({ ...value, ...patch });
  };

  function pick(id: Provider) {
    if (id === value.provider) return;
    set({ provider: id, model: id === "local" ? "" : (PROVIDERS.find((p) => p.id === id)?.suggestions[0] ?? ""),
          base_url: id === "openai_compatible" ? (value.base_url ?? OVH_AI_ENDPOINTS) : null });
  }

  async function runTest() {
    setTesting(true);
    setTest(null);
    try {
      setTest(await api<ModelTest>("/models/test", { method: "POST", ...jsonBody(value) }));
    } catch (err) {
      setTest({ ok: false, model: value.model, error: err instanceof Error ? err.message : "Test failed" });
    } finally {
      setTesting(false);
    }
  }

  const localModels = options?.local_models ?? [];
  const keySource = value.provider === "local" ? null : options?.keys[value.provider];

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>AI model</CardTitle>
        <CardDescription>
          Which model writes the answers. Search (embeddings) is set on the server and doesn&apos;t change when you
          switch, so the documents don&apos;t need re-indexing.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p className="text-destructive text-sm">Could not load the model options: {error}</p>}
        {options?.local_available === false && (
          <p className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
            There is no self-hosted model on this server (no Ollama). Choose an AI API below, or the assistant
            can&apos;t answer.
          </p>
        )}

        <div role="radiogroup" aria-label="Model provider" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={value.provider === p.id}
              disabled={p.id === "local" && options?.local_available === false}
              onClick={() => pick(p.id)}
              className={cn(
                "rounded-lg border p-3 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                value.provider === p.id ? "border-primary bg-primary/5 ring-primary/30 ring-2" : "hover:bg-muted"
              )}>
              <span className="font-medium">{p.title}</span>
              <span className="text-muted-foreground mt-1 block text-xs">{p.description}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="model-name">Model</Label>
            {value.provider === "local" ? (
              <select
                id="model-name"
                value={value.model}
                onChange={(e) => set({ model: e.target.value })}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm">
                <option value="">Server default ({options?.default_local_model ?? "…"})</option>
                {localModels
                  .filter((m) => m !== options?.default_local_model)
                  .map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
              </select>
            ) : (
              <>
                <Input
                  id="model-name"
                  list="model-suggestions"
                  value={value.model}
                  required
                  maxLength={200}
                  className="font-mono"
                  onChange={(e) => set({ model: e.target.value })}
                />
                <datalist id="model-suggestions">
                  {provider.suggestions.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </>
            )}
            <p className="text-muted-foreground text-xs">
              {value.provider === "local"
                ? "Models installed with Ollama on this server. A larger model must fit in the GPU's memory."
                : "The provider's exact name of a chat model (not a safety “Guard” or embedding model). Use “Test” to check it before saving."}
            </p>
          </div>

          {value.provider === "openai_compatible" && (
            <div className="space-y-2">
              <Label htmlFor="base-url">API address (base URL)</Label>
              <Input
                id="base-url"
                type="url"
                required
                className="font-mono"
                value={value.base_url ?? ""}
                placeholder={OVH_AI_ENDPOINTS}
                onChange={(e) => set({ base_url: e.target.value || null })}
              />
              <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => set({ base_url: OVH_AI_ENDPOINTS })}>
                Use OVHcloud AI Endpoints
              </Button>
            </div>
          )}
        </div>

        {value.provider !== "local" && (
          <ApiKeyField provider={value.provider} source={keySource ?? null} onSaved={reload} />
        )}

        {value.provider !== "local" && (
          <p className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
            With this option, each visitor question and the matching passages from your documents are sent to{" "}
            {value.provider === "openai_compatible" ? "that provider" : provider.title}. Check with compliance before
            switching, and keep an eye on the provider&apos;s bill.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" disabled={testing || (value.provider !== "local" && !value.model)} onClick={runTest}>
            {testing ? "Testing…" : "Test this model"}
          </Button>
          {test?.ok && (
            <span className="text-sm">
              <Badge variant="success">Works</Badge> {test.model} answered in {(test.latency_ms / 1000).toFixed(1)} s:{" "}
              <q className="text-muted-foreground">{test.reply}</q>
            </span>
          )}
          {test && !test.ok && (
            <span className="text-destructive text-sm">
              <Badge variant="destructive">Failed</Badge> {test.error}
            </span>
          )}
        </div>
        <p className="text-muted-foreground text-xs">
          The choice applies to new answers once you save the settings. Before switching for good, run the quality
          test with this model (<code>eval_rag.py --model saved</code>).
        </p>
      </CardContent>
    </Card>
  );
}

function ApiKeyField({ provider, source, onSaved }: { provider: ApiProvider; source: "admin" | "env" | null; onSaved: () => void }) {
  const [key, setKey] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  async function save(apiKey: string) {
    setSaving(true);
    try {
      await api(`/models/keys/${provider}`, { method: "PUT", ...jsonBody({ api_key: apiKey }) });
      setKey("");
      toast.success(apiKey ? "API key saved." : "Saved API key removed.");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the key");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="api-key">API key{provider === "openai_compatible" && " (optional)"}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="api-key"
          type="password"
          autoComplete="off"
          className="max-w-md font-mono"
          value={key}
          placeholder={source ? "•••••••• (enter a new key to replace it)" : "Paste the provider's API key"}
          onChange={(e) => setKey(e.target.value)}
        />
        <Button type="button" variant="secondary" disabled={!key.trim() || saving} onClick={() => save(key.trim())}>
          Save key
        </Button>
        {source === "admin" && (
          <Button type="button" variant="ghost" disabled={saving} onClick={() => save("")}>
            Remove saved key
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        {source ? `${KEY_SOURCE[source]}. ` : "No key yet. "}
        Keys are stored on the server and never shown again.
        {provider === "openai_compatible" &&
          " OVHcloud AI Endpoints also works without a key, limited to 2 requests per minute: enough to try a model, not for visitors. Use an AI Endpoints access key (Public Cloud > AI Endpoints > API keys) for production."}
      </p>
    </div>
  );
}
