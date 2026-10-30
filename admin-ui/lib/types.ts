// Shapes returned by the backend admin API (backend/app/admin.py).

export type DocumentRow = {
  filename: string;
  title: string;
  chunks: number;
  pages_with_text: number;
  ingested_at: string | null;
  size_bytes: number | null;
  indexed: boolean;
};

export type IngestResult = {
  filename: string;
  status: string;
  chunks: number;
  pages: number;
  empty_pages: number[];
};

export type DocumentText = {
  filename: string;
  title: string;
  pages: { page: number; chunks: string[] }[];
};

export type SiteEntry = { url: string; kind: "page" | "section"; title: string; section: string; crawled_at: string | null };

export type SiteIndex = { site_url: string; last_crawl: string | null; crawling: boolean; entries: SiteEntry[] };

export type CrawlResult = { pages: number; entries: number; added: number; unchanged: number; removed: number; errors: string[] };

export type Provider = "local" | "anthropic" | "openai" | "openai_compatible";
export type ApiProvider = Exclude<Provider, "local">;

export type ChatModelChoice = {
  provider: Provider;
  model: string; // "" = the server's default local model (CHAT_MODEL)
  base_url: string | null; // openai_compatible only
};

export type AssistantSettings = {
  assistant_name: string;
  organization_name: string;
  greeting: { en: string; fr: string; ar: string };
  suggestions: { en: string[]; fr: string[]; ar: string[] };
  business_rules: string;
  extra_instructions: string;
  color: string;
  contact_url: string | null;
  chat_model: ChatModelChoice;
  usage_limits: UsageLimits;
};

/** Token limits (input + output); 0 = no limit. */
export type UsageLimits = {
  visitor_daily_tokens: number;
  platform_daily_tokens: number;
  platform_monthly_tokens: number;
  message: { en: string; fr: string; ar: string };
};

/** GET /admin/models. API keys are never returned: only where the key in use comes from. */
export type ModelOptions = {
  current: ChatModelChoice;
  default_local_model: string;
  local_available: boolean;
  local_models: string[];
  keys: Record<ApiProvider, "admin" | "env" | null>;
  catalog: CatalogProvider[];
};

/** A popular AI API from the backend's catalog (app/providers_catalog.py). */
export type CatalogProvider = {
  id: string;
  name: string;
  provider: ApiProvider;
  base_url: string | null; // openai_compatible only
  key_url: string; // where to create an API key
  models: string[]; // examples, when the provider's own list can't be read
  key: "admin" | "env" | null; // where its key comes from, never the key
};

export type ModelTest =
  | { ok: true; model: string; reply: string; latency_ms: number; usage: { prompt_tokens: number; completion_tokens: number } }
  | { ok: false; model: string; error: string };

export type RuleDraft = {
  rules: string;
  model: string;
  pages: number;
  documents: number;
  latency_ms: number;
  usage: { prompt_tokens: number; completion_tokens: number };
};

export type Conversation = {
  id: number;
  created_at: string;
  session_id: string | null;
  page_url: string | null;
  lang: string | null;
  question: string;
  answer: string;
  sources: { id: number; kind: "document" | "page"; title: string; filename?: string; page?: number; url?: string; section?: string; score: number }[];
  cited: number[];
  grounded: boolean;
  status: "ok" | "error" | "aborted" | "limited"; // limited: a token limit was reached, no model called
  latency_ms: number | null;
  first_token_ms: number | null;
  model: string | null; // e.g. "local:qwen3:8b"; null on rows logged before models were recorded
  prompt_tokens: number | null;
  completion_tokens: number | null;
};

/** Token usage of one chat model over the stats period (no prices: providers' rates change). */
export type ModelUsage = { model: string | null; questions: number; prompt_tokens: number; completion_tokens: number };

export type Stats = {
  days: number;
  totals: {
    questions: number;
    answered: number;
    errors: number;
    unanswered: number;
    sessions: number;
    answer_rate: number | null;
    avg_latency_ms: number | null;
    avg_first_token_ms: number | null;
    prompt_tokens: number;
    completion_tokens: number;
    /** Over conversations whose model reported token usage; null when there are none. */
    avg_prompt_tokens_per_session: number | null;
    avg_completion_tokens_per_session: number | null;
  };
  per_day: {
    day: string;
    questions: number;
    answered: number;
    errors: number;
    unanswered: number;
    prompt_tokens: number;
    completion_tokens: number;
  }[];
  per_model: ModelUsage[];
  recent_unanswered: { question: string; created_at: string }[];
  index: { document_chunks: number; documents: number; site_entries: number };
  models: { chat: string; embed: string };
  /** Platform token usage for the limits (UTC day and month), whatever `days` is. */
  limits: {
    today: { used: number; limit: number };
    month: { used: number; limit: number };
    visitor_daily_tokens: number;
  };
};
