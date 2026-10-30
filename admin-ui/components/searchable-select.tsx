"use client";

import * as React from "react";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: string; hint?: string; disabled?: boolean };

type Props = {
  id?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Offer the typed text as a value when nothing matches (e.g. a model the list doesn't show yet). */
  allowCustom?: boolean;
  disabled?: boolean;
  className?: string;
};

/** A select with a search box: type to filter, arrows + Enter to pick, Escape to close. */
export function SearchableSelect({
  id,
  options,
  value,
  onChange,
  placeholder = "Choose…",
  searchPlaceholder = "Search…",
  emptyText = "Nothing found.",
  allowCustom = false,
  disabled = false,
  className
}: Props) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const root = React.useRef<HTMLDivElement>(null);
  const listId = React.useId();

  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => `${o.label} ${o.value} ${o.hint ?? ""}`.toLowerCase().includes(q))
    : options;
  const custom = allowCustom && q && !options.some((o) => o.value.toLowerCase() === q) ? query.trim() : null;
  const items: SelectOption[] = custom ? [...filtered, { value: custom, label: `Use “${custom}”` }] : filtered;
  const selected = options.find((o) => o.value === value);

  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function pick(option: SelectOption) {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[active]) pick(items[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          setActive(0);
        }}
        className="border-input bg-background flex h-9 w-full items-center justify-between gap-2 rounded-md border px-3 text-start text-sm disabled:cursor-not-allowed disabled:opacity-50">
        <span className={cn("truncate", !selected && !value && "text-muted-foreground")}>
          {selected?.label ?? (value || placeholder)}
        </span>
        <ChevronsUpDownIcon className="size-4 shrink-0 opacity-50" />
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute z-50 mt-1 w-full min-w-64 rounded-md border shadow-md">
          <input
            autoFocus
            value={query}
            placeholder={searchPlaceholder}
            role="combobox"
            aria-controls={listId}
            aria-expanded
            aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="w-full border-b bg-transparent px-3 py-2 text-sm outline-none"
          />
          <ul id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1">
            {items.length === 0 && <li className="text-muted-foreground px-2 py-2 text-sm">{emptyText}</li>}
            {items.map((o, i) => (
              <li
                key={`${o.value}-${i}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o.value === value}
                aria-disabled={o.disabled}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o)}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm",
                  i === active && "bg-accent text-accent-foreground",
                  o.disabled && "cursor-not-allowed opacity-50"
                )}>
                <CheckIcon className={cn("mt-0.5 size-4 shrink-0", o.value === value ? "opacity-100" : "opacity-0")} />
                <span className="min-w-0">
                  <span className="block truncate">{o.label}</span>
                  {o.hint && <span className="text-muted-foreground block truncate text-xs">{o.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
