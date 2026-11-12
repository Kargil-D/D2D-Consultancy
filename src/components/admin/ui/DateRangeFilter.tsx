"use client";

import DateInput from "@/components/admin/ui/DateInput";

export type DatePreset = "" | "today" | "yesterday" | "custom";

export interface DateRangeValue {
  preset: DatePreset;
  /** yyyy-mm-dd, used when preset is "custom". */
  from: string;
  to: string;
}

export const EMPTY_DATE_RANGE: DateRangeValue = { preset: "", from: "", to: "" };

/** A day in India time as yyyy-mm-dd, `offsetDays` from today. */
function istDay(offsetDays = 0): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Turns the filter's value into an inclusive from/to day range (yyyy-mm-dd); empty strings mean "no bound". */
export function resolveDateRange(v: DateRangeValue): { from: string; to: string } {
  if (v.preset === "today") return { from: istDay(), to: istDay() };
  if (v.preset === "yesterday") return { from: istDay(-1), to: istDay(-1) };
  if (v.preset === "custom") return { from: v.from, to: v.to };
  return { from: "", to: "" };
}

const selectCls = "px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white";

/**
 * Column date filter for list toolbars: Any / Today / Yesterday / Custom range. Custom reveals a
 * From–To pair of the shared DateInput picker; either end may be left open.
 */
export default function DateRangeFilter({
  label,
  value,
  onChange,
}: {
  /** Column name, e.g. "Created" — shown in the "Any …" option. */
  label: string;
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <select
        value={value.preset}
        onChange={(e) => onChange({ ...value, preset: e.target.value as DatePreset })}
        className={selectCls}
        aria-label={`${label} filter`}
      >
        <option value="">Any {label.toLowerCase()}</option>
        <option value="today">{label}: Today</option>
        <option value="yesterday">{label}: Yesterday</option>
        <option value="custom">{label}: Custom…</option>
      </select>
      {value.preset === "custom" && (
        <div className="flex items-center gap-1.5">
          <div className="w-40">
            <DateInput value={value.from} onChange={(iso) => onChange({ ...value, from: iso })} max={value.to || undefined} placeholder="From" />
          </div>
          <span className="text-xs text-slate-400">to</span>
          <div className="w-40">
            <DateInput value={value.to} onChange={(iso) => onChange({ ...value, to: iso })} min={value.from || undefined} placeholder="To" />
          </div>
        </div>
      )}
    </div>
  );
}
