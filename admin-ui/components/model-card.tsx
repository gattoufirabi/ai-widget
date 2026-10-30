"use client";

import * as React from "react";
import { ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect, type SelectOption } from "@/components/searchable-select";
import { api, jsonBody, useApi } from "@/lib/api";
import type { ApiProvider, CatalogProvider, ChatModelChoice, ModelOptions, ModelTest } from "@/lib/types";

const LOCAL = "local";
const CUSTOM = "custom"; // an OpenAI-compatible API that isn't in the catalog

const KEY_SOURCE: Record<string, string> = {
  admin: "Key saved in the admin panel",
  env: "Key set in the server's .env file"
};

type Props = {
  value: ChatModelChoice;
  onChange: (value: ChatModelChoice) => void;
};

const hostOf = (url: string | null) => {
  try {
    return url ? new URL(url).hostname : "";
  } catch {
    return "";
  }
};

/** Which catalog entry the saved choice is ("local", a catalog id, or "custom"). */
function presetOf(choice: ChatModelChoice, catalog: CatalogProvider[]): string {
  if (choice.provider === "local") return LOCAL;
  if (choice.provider !== "openai_compatible") return choice.provider;
  const host = hostOf(choice.base_url);
  return catalog.find((p) => p.provider === "openai_compatible" && hostOf(p.base_url) === host)?.id ?? CUSTOM;
}

/** "AI model" card of the settings page: which model writes the answers. Saved with the other settings. */
export function ModelCard({ value, onChange }: Props) {
  const { data: options, error, reload } = useApi<ModelOptions>("/models");
  const catalog = React.useMemo(() => options?.catalog ?? [], [options]);
  const [test, setTest] = React.useState<ModelTest | null>(null);
  const [testing, setTesting] = React.useState(false);
  const [keyVersion, setKeyVersion] = React.useState(0); // a saved key re-reads the model list
  const preset = presetOf(value, catalog);
  const entry = catalog.find((p) => p.id === preset);
  const set = (patch: Partial<ChatModelChoice>) => {
    setTest(null);
    onChange({ ...value, ...patch });
  };

  function pickPreset(id: string) {
    if (id === preset) return;
    if (id === LOCAL) return set({ provider: "local", model: "", base_url: null });
    if (id === CUSTOM) return set({ provider: "openai_compatible", model: "", base_url: null });
    const p = catalog.find((c) => c.id === id);
    if (p) set({ provider: p.provider, model: p.models[0] ?? "", base_url: p.base_url });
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

  const providerOptions: SelectOption[] = [
    {
      value: LOCAL,
      label: "Self-hosted (Ollama)",
      hint:
        options?.local_available === false
          ? "Not available: no Ollama on this server"
          : "On this server: questions never leave it; fixed monthly cost",
      disabled: options?.local_available === false
    },
    ...catalog.map((p) => ({
      value: p.id,
      label: p.name,
      hint: `${p.base_url ? hostOf(p.base_url) : p.provider === "anthropic" ? "api.anthropic.com" : "api.openai.com"}${p.key ? " · key saved" : ""}`
    })),
    { value: CUSTOM, label: "Other OpenAI-compatible API", hint: "Enter its address yourself" }
  ];

  const apiProvider = value.provider === "local" ? null : (value.provider as ApiProvider);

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
        {options?.local_available === false && value.provider === "local" && (
          <p className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
            There is no self-hosted model on this server (no Ollama). Choose an AI API below, or the assistant
            can&apos;t answer.
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="model-provider">Provider</Label>
            <SearchableSelect
              id="model-provider"
              options={providerOptions}
              value={preset}
              onChange={pickPreset}
              searchPlaceholder="Search a provider…"
            />
            {entry && (
              <a href={entry.key_url} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 text-xs underline">
                Create an API key at {entry.name} <ExternalLinkIcon className="size-3" />
              </a>
            )}
          </div>

          {preset === CUSTOM && (
            <div className="space-y-2">
              <Label htmlFor="base-url">API address (base URL)</Label>
              <Input
                id="base-url"
                type="url"
                required
                className="font-mono"
                value={value.base_url ?? ""}
                placeholder="https://api.example.com/v1"
                onChange={(e) => set({ base_url: e.target.value || null })}
              />
              <p className="text-muted-foreground text-xs">Any API that speaks OpenAI&apos;s Chat Completions format.</p>
            </div>
          )}
        </div>

        {apiProvider && (
          <ApiKeyField
            provider={apiProvider}
            baseUrl={value.base_url}
            onSaved={() => {
              reload();
              setKeyVersion((v) => v + 1);
            }}
          />
        )}

        <ModelField value={value} options={options} entry={entry} keyVersion={keyVersion} onChange={(model) => set({ model })} />

        {value.provider !== "local" && (
          <p className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
            With this option, each visitor question and the matching passages from your documents are sent to{" "}
            {entry?.name ?? "that provider"}. Check with compliance before switching, and keep an eye on the
            provider&apos;s bill (Settings &gt; Usage limits can cap it).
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

/** The model list: the provider's own (read with the saved key), else the catalog's examples. */
function ModelField({
  value,
  options,
  entry,
  keyVersion,
  onChange
}: {
  value: ChatModelChoice;
  options: ModelOptions | undefined;
  entry: CatalogProvider | undefined;
  keyVersion: number;
  onChange: (model: string) => void;
}) {
  const [listed, setListed] = React.useState<{ key: string; models: string[]; error: string | null } | null>(null);
  const [refresh, setRefresh] = React.useState(0);
  const canList = value.provider !== "local" && !(value.provider === "openai_compatible" && !value.base_url);
  const key = `${value.provider}|${value.base_url ?? ""}#${refresh}.${keyVersion}`;

  React.useEffect(() => {
    if (!canList) return;
    let cancelled = false;
    api<{ models: string[]; error: string | null }>("/models/available", {
      method: "POST",
      ...jsonBody({ provider: value.provider, base_url: value.base_url })
    })
      .then((r) => !cancelled && setListed({ key, ...r }))
      .catch((err: Error) => !cancelled && setListed({ key, models: [], error: err.message }));
    return () => {
      cancelled = true;
    };
  }, [canList, key, value.provider, value.base_url]);

  const loading = canList && listed?.key !== key;
  const current = listed?.key === key ? listed : null;
  const load = () => setRefresh((n) => n + 1);

  if (value.provider === "local") {
    const local = options?.local_models ?? [];
    const localOptions: SelectOption[] = [
      { value: "", label: `Server default (${options?.default_local_model ?? "…"})` },
      ...local.filter((m) => m !== options?.default_local_model).map((m) => ({ value: m, label: m }))
    ];
    return (
      <div className="space-y-2">
        <Label htmlFor="model-name">Model</Label>
        <SearchableSelect id="model-name" options={localOptions} value={value.model} onChange={onChange} searchPlaceholder="Search a model…" />
        <p className="text-muted-foreground text-xs">Models installed with Ollama on this server. A larger model must fit in the GPU&apos;s memory.</p>
      </div>
    );
  }

  const fromProvider = current?.models ?? [];
  const names = fromProvider.length ? fromProvider : (entry?.models ?? []);
  const modelOptions: SelectOption[] = names.map((m) => ({ value: m, label: m }));
  if (value.model && !names.includes(value.model)) modelOptions.unshift({ value: value.model, label: value.model, hint: "Current choice" });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="model-name">Model</Label>
        <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={load}>
          <RefreshCwIcon className={loading ? "animate-spin" : undefined} />
          Refresh list
        </Button>
      </div>
      <SearchableSelect
        id="model-name"
        options={modelOptions}
        value={value.model}
        onChange={onChange}
        placeholder={loading ? "Loading the provider's models…" : "Choose a model"}
        searchPlaceholder="Search a model…"
        emptyText="No model found. Type its exact name to use it."
        allowCustom
      />
      <p className="text-muted-foreground text-xs">
        {fromProvider.length
          ? `${fromProvider.length} chat models offered by the provider to your key.`
          : current?.error
            ? `The provider's list couldn't be read (${current.error}). ${names.length ? "Examples shown; " : ""}save the API key above, then refresh.`
            : "Save the API key above to see the provider's models."}{" "}
        Use “Test this model” before saving.
      </p>
    </div>
  );
}

function ApiKeyField({ provider, baseUrl, onSaved }: { provider: ApiProvider; baseUrl: string | null; onSaved: () => void }) {
  const [key, setKey] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const query = new URLSearchParams({ provider, ...(baseUrl ? { base_url: baseUrl } : {}) }).toString();
  const needsAddress = provider === "openai_compatible" && !baseUrl;
  const { data: status, reload } = useApi<{ source: "admin" | "env" | null }>(needsAddress ? null : `/models/key-source?${query}`);
  const source = status?.source ?? null;

  async function save(apiKey: string) {
    setSaving(true);
    try {
      await api(`/models/keys/${provider}`, { method: "PUT", ...jsonBody({ api_key: apiKey, base_url: baseUrl }) });
      setKey("");
      toast.success(apiKey ? "API key saved." : "Saved API key removed.");
      reload();
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the key");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="api-key">API key{provider === "openai_compatible" && " (if the provider needs one)"}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="api-key"
          type="password"
          autoComplete="off"
          className="max-w-md font-mono"
          value={key}
          disabled={needsAddress}
          placeholder={source ? "•••••••• (enter a new key to replace it)" : "Paste the provider's API key"}
          onChange={(e) => setKey(e.target.value)}
        />
        <Button type="button" variant="secondary" disabled={!key.trim() || saving || needsAddress} onClick={() => save(key.trim())}>
          Save key
        </Button>
        {source === "admin" && (
          <Button type="button" variant="ghost" disabled={saving} onClick={() => save("")}>
            Remove saved key
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        {needsAddress ? "Enter the API address first. " : source ? `${KEY_SOURCE[source]}. ` : "No key yet. "}
        Keys are stored on the server, one per provider, and never shown again.
      </p>
    </div>
  );
}
