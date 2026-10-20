"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/lib/api";
import type { Stats, UsageLimits } from "@/lib/types";

const LANGS = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "ar", label: "العربية" }
] as const;

const LIMITS: { key: "visitor_daily_tokens" | "platform_daily_tokens" | "platform_monthly_tokens"; label: string; help: string }[] = [
  {
    key: "visitor_daily_tokens",
    label: "Per visitor, per day",
    help: "Tokens one visitor can use in a day (counted by IP address, in memory only: starts again if the server restarts)."
  },
  { key: "platform_daily_tokens", label: "Whole website, per day", help: "All visitors together, per day (UTC)." },
  { key: "platform_monthly_tokens", label: "Whole website, per month", help: "All visitors together, per calendar month (UTC)." }
];

const n = (v: number) => v.toLocaleString();

/** Token limits (input + output). 0 = no limit. Saved with the other settings. */
export function UsageLimitsCard({ value, onChange }: { value: UsageLimits; onChange: (value: UsageLimits) => void }) {
  const { data: stats } = useApi<Stats>("/stats?days=1");
  const used = stats?.limits;

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Usage limits</CardTitle>
        <CardDescription>
          Caps on tokens (input + output) to keep AI API bills under control. 0 = no limit. When a limit is reached,
          visitors get the message below instead of an answer, and no model is called. The answer that crosses a limit
          is still finished.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 md:grid-cols-3">
          {LIMITS.map(({ key, label, help }) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={`limit-${key}`}>{label}</Label>
              <Input
                id={`limit-${key}`}
                type="number"
                min={0}
                step={1000}
                className="font-mono"
                value={value[key]}
                onChange={(e) => onChange({ ...value, [key]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
              />
              <p className="text-muted-foreground text-xs">{help}</p>
            </div>
          ))}
        </div>
        {used && (
          <p className="text-muted-foreground text-sm">
            Used so far: <strong className="text-foreground">{n(used.today.used)}</strong> tokens today
            {used.today.limit ? ` of ${n(used.today.limit)}` : ""},{" "}
            <strong className="text-foreground">{n(used.month.used)}</strong> this month
            {used.month.limit ? ` of ${n(used.month.limit)}` : ""}.
          </p>
        )}
        <div className="space-y-2">
          <Label>Message when a limit is reached</Label>
          <div className="grid gap-3 md:grid-cols-3">
            {LANGS.map(({ code, label }) => (
              <Textarea
                key={code}
                aria-label={`Limit message (${label})`}
                dir={code === "ar" ? "rtl" : "ltr"}
                rows={3}
                maxLength={500}
                value={value.message[code]}
                onChange={(e) => onChange({ ...value, message: { ...value.message, [code]: e.target.value } })}
              />
            ))}
          </div>
          <p className="text-muted-foreground text-xs">In the language of the visitor&apos;s question: English, French, Arabic.</p>
        </div>
      </CardContent>
    </Card>
  );
}
