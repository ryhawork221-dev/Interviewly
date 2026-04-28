"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

export type AdminMultiSelectOption = { id: string; label: string };

/**
 * Multi-select with search, chips on the trigger, and a portal dropdown (escapes overflow: hidden / table scroll).
 */
export function AdminResourceMultiSelect({
  label,
  options,
  value,
  onChange,
  disabled,
  placeholder = "Search and select…",
}: {
  label: string;
  options: AdminMultiSelectOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [panelBox, setPanelBox] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const labelById = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of options) m.set(o.id, o.label);
    return m;
  }, [options]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const gap = 4;
    const maxH = Math.min(280, Math.max(120, window.innerHeight - r.bottom - gap - 8));
    setPanelBox({
      top: r.bottom + gap,
      left: r.left,
      width: Math.max(r.width, 200),
      maxHeight: maxH,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open || disabled) {
      setPanelBox(null);
      return;
    }
    updatePosition();
    const ro = new ResizeObserver(() => updatePosition());
    const trig = triggerRef.current;
    if (trig) ro.observe(trig);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, disabled, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t)) return;
      if (panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const valueSet = useMemo(() => new Set(value), [value]);

  const toggle = (id: string) => {
    const next = new Set(value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  };

  const removeId = (id: string) => {
    onChange(value.filter((v) => v !== id));
  };

  const dropdown =
    open &&
    !disabled &&
    panelBox &&
    typeof document !== "undefined" ? (
      <div
        ref={panelRef}
        style={{
          position: "fixed",
          top: panelBox.top,
          left: panelBox.left,
          width: panelBox.width,
          maxHeight: panelBox.maxHeight,
          zIndex: 99999,
        }}
        className="flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        role="listbox"
        aria-multiselectable
      >
        <div className="shrink-0 border-b border-zinc-100 p-2 dark:border-zinc-800">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter…"
            className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-sm outline-none ring-blue-500/30 focus:ring-2 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            autoFocus
            onClick={(e) => e.stopPropagation()}
          />
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-sm text-zinc-500 dark:text-zinc-400">No matches</li>
          ) : (
            filtered.map((o) => {
              const checked = valueSet.has(o.id);
              return (
                <li key={o.id}>
                  <label className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/80">
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 dark:border-zinc-600 dark:bg-zinc-800"
                      checked={checked}
                      onChange={() => toggle(o.id)}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <span className="min-w-0 flex-1 text-sm text-zinc-800 dark:text-zinc-200">{o.label}</span>
                  </label>
                </li>
              );
            })
          )}
        </ul>
      </div>
    ) : null;

  return (
    <div className="relative w-full min-w-[220px] max-w-[min(100%,20rem)]">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={[
          "flex min-h-[2.75rem] w-full flex-wrap items-center gap-1 rounded-lg border px-2 py-1.5 text-left text-sm transition-colors",
          disabled
            ? "cursor-not-allowed border-zinc-200 bg-zinc-50 opacity-60 dark:border-zinc-800 dark:bg-zinc-900"
            : open
              ? "border-blue-500 ring-2 ring-blue-500/20 dark:border-blue-400 dark:ring-blue-400/20"
              : "border-zinc-300 bg-white hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:border-zinc-500",
        ].join(" ")}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        {value.length === 0 ? (
          <span className="flex-1 text-zinc-400 dark:text-zinc-500">{placeholder}</span>
        ) : (
          value.map((id) => (
            <span
              key={id}
              className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-zinc-200 px-1.5 py-0.5 text-xs font-medium text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100"
            >
              <span className="truncate">{labelById.get(id) ?? id}</span>
              {!disabled ? (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeId(id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      removeId(id);
                    }
                  }}
                  className="ml-0.5 shrink-0 cursor-pointer rounded p-0.5 text-zinc-600 hover:bg-zinc-300 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-600 dark:hover:text-zinc-50"
                  aria-label={`Remove ${labelById.get(id) ?? id}`}
                >
                  ×
                </span>
              ) : null}
            </span>
          ))
        )}
        <span className="ml-auto shrink-0 text-zinc-400 dark:text-zinc-500" aria-hidden>
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {dropdown ? createPortal(dropdown, document.body) : null}
    </div>
  );
}
