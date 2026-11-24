"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { inputCls } from "@/components/admin/ui/Field";
import type { AdminOption } from "@/types/admin";

interface DestinationMultiSelectProps {
  /** Already-loaded destination options (e.g. destinationsApi.options()). */
  destinations: AdminOption[];
  /** Selected destination ids, in trip order — the first one is the primary destination. */
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
}

/** Searchable multi-select with removable chips for picking several Destinations in order —
 * same chip/dropdown pattern as CityMultiSelect's scoped mode. The first chip is labelled
 * "Primary" because callers (e.g. the quotation builder) treat it as the main destination. */
export default function DestinationMultiSelect({
  destinations,
  value,
  onChange,
  placeholder = "Search or select destination...",
}: DestinationMultiSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  const nameById = new Map(destinations.map((d) => [d.id, d.name]));
  const selected = new Set(value);
  const trimmedQuery = query.trim().toLowerCase();
  const filtered = destinations.filter((d) => !selected.has(d.id) && (!trimmedQuery || d.name.toLowerCase().includes(trimmedQuery)));

  const add = (id: string) => {
    if (selected.has(id)) return;
    onChange([...value, id]);
    setQuery("");
  };

  const remove = (id: string) => onChange(value.filter((v) => v !== id));

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id, i) => {
            const name = nameById.get(id) ?? "…";
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-medium border border-blue-200"
              >
                {name}
                {i === 0 && value.length > 1 && <span className="text-[10px] font-semibold uppercase text-blue-500">· Primary</span>}
                <button type="button" onClick={() => remove(id)} className="hover:text-blue-900" aria-label={`Remove ${name}`}>
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="relative" ref={containerRef}>
        <input
          type="text"
          className={inputCls}
          value={query}
          placeholder={value.length > 0 ? "Add another destination..." : placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (filtered.length > 0) add(filtered[0].id);
            } else if (e.key === "Backspace" && !query && value.length > 0) {
              remove(value[value.length - 1]);
            }
          }}
        />
        {open && (
          <div className="absolute z-10 mt-1 w-full max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
            {filtered.length > 0 ? (
              filtered.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="block w-full text-left px-3 py-2 text-sm hover:bg-slate-50"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    add(d.id);
                  }}
                >
                  {d.name}
                </button>
              ))
            ) : (
              <div className="px-3 py-2 text-sm text-slate-400">No destinations found</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
