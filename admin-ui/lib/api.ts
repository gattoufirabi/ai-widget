"use client";

import * as React from "react";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

/** Call the backend admin API through this app's /api/admin proxy. Redirects to login on 401. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`/api/admin${path}`, { cache: "no-store", ...init });
  if (resp.status === 401 && path !== "/login") {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    throw new ApiError(401, "Not signed in");
  }
  const body = resp.headers.get("content-type")?.includes("json") ? await resp.json() : null;
  if (!resp.ok) {
    const detail = body?.detail;
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((d: { msg?: string; loc?: string[] }) => `${d.loc?.slice(-1)[0] ?? ""}: ${d.msg}`).join("; ")
          : `Request failed (${resp.status})`;
    throw new ApiError(resp.status, message);
  }
  return body as T;
}

export const jsonBody = (data: unknown): RequestInit => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data)
});

/** Load data from the admin API; `reload()` refetches. */
export function useApi<T>(path: string | null) {
  const [state, setState] = React.useState<{ data?: T; error?: string; loading: boolean }>({
    loading: path !== null
  });
  const [version, setVersion] = React.useState(0);

  React.useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    api<T>(path)
      .then((data) => !cancelled && setState({ data, loading: false }))
      .catch((err: Error) => !cancelled && setState((s) => ({ ...s, error: err.message, loading: false })));
    return () => {
      cancelled = true;
    };
  }, [path, version]);

  const reload = React.useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}
