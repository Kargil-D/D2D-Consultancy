"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft, ChevronRight, Search, Download, CheckCheck, Users, TrendingUp, Paintbrush, Eraser, MousePointerClick,
} from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import Breadcrumb from "@/components/admin/ui/Breadcrumb";
import { useToast } from "@/components/admin/ui/Toast";
import { rosterApi } from "@/lib/adminApi";
import type { AdminRosterGrid, RosterStatus } from "@/types/admin";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const todayStr = () => new Date().toISOString().slice(0, 10);
const pad2 = (n: number) => String(n).padStart(2, "0");

const STATUSES: RosterStatus[] = ["Present", "Absent", "LOP", "Holiday"];

/** Keyboard shortcuts on a focused cell. */
const KEY_TO_STATUS: Record<string, RosterStatus | null> = { p: "Present", a: "Absent", l: "LOP", h: "Holiday", delete: null, backspace: null };

/** A brush paints its status onto every cell clicked or dragged over; "Clear" un-marks them. */
type Brush = RosterStatus | "Clear";

/** Letter shown in the cell — LOP and Holiday would otherwise both read as "L"/"H" from the first char anyway, made explicit here. */
const CELL_LETTER: Record<RosterStatus, string> = { Present: "P", Absent: "A", LOP: "L", Holiday: "H" };

const CELL_STYLES: Record<RosterStatus | "Unmarked" | "Weekend", string> = {
  Present: "bg-emerald-500 text-white",
  Absent: "bg-rose-500 text-white",
  LOP: "bg-orange-500 text-white",
  Holiday: "bg-violet-500 text-white",
  Unmarked: "bg-slate-100 text-slate-300 hover:bg-slate-200",
  Weekend: "bg-slate-50 text-slate-300",
};

const STATUS_LABEL: Record<RosterStatus, string> = { Present: "Present", Absent: "Absent", LOP: "LOP (loss of pay)", Holiday: "Holiday" };

const SUMMARY_KEY: Record<RosterStatus, "present" | "absent" | "lop" | "holiday"> = {
  Present: "present", Absent: "absent", LOP: "lop", Holiday: "holiday",
};

export default function AdminRosterPage() {
  const { notify } = useToast();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1-12
  const [search, setSearch] = useState("");
  const [grid, setGrid] = useState<AdminRosterGrid | null>(null);
  const [loading, setLoading] = useState(true);
  const [bulking, setBulking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await rosterApi.grid({ year, month, search: search || undefined });
    if (res.success) setGrid(res.data);
    else notify(res.message || "Unable to load roster", "error");
    setLoading(false);
  }, [year, month, search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const shiftMonth = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m > 12) { m = 1; y += 1; }
    if (m < 1) { m = 12; y -= 1; }
    setMonth(m);
    setYear(y);
  };

  const goToday = () => {
    setYear(now.getFullYear());
    setMonth(now.getMonth() + 1);
  };

  const days = useMemo(() => (grid ? Array.from({ length: grid.daysInMonth }, (_, i) => i + 1) : []), [grid]);
  const dateKey = (day: number) => `${year}-${pad2(month)}-${pad2(day)}`;
  const isWeekend = (day: number) => new Date(year, month - 1, day).getDay() === 0;
  const isToday = (day: number) => dateKey(day) === todayStr();
  const todayInMonth = grid ? days.some((d) => isToday(d)) : false;

  const statusAt = (employeeId: string, key: string) => grid?.employees.find((e) => e.id === employeeId)?.days[key];

  /** Optimistic local update — the grid responds instantly; the save happens after. */
  const setLocal = (employeeId: string, key: string, next: RosterStatus | null) => {
    setGrid((g) => {
      if (!g) return g;
      const current = g.employees.find((e) => e.id === employeeId)?.days[key];
      if ((current ?? null) === next) return g;
      return {
        ...g,
        employees: g.employees.map((e) => {
          if (e.id !== employeeId) return e;
          const nextDays = { ...e.days };
          if (next === null) delete nextDays[key];
          else nextDays[key] = next;
          const count = (s: RosterStatus) => Object.values(nextDays).filter((v) => v === s).length;
          return { ...e, days: nextDays, presentCount: count("Present"), absentCount: count("Absent"), lopCount: count("LOP"), holidayCount: count("Holiday") };
        }),
        summary: (() => {
          const s = { ...g.summary };
          if (current) s[SUMMARY_KEY[current]] -= 1;
          if (next) s[SUMMARY_KEY[next]] += 1;
          return s;
        })(),
      };
    });
  };

  /** Sets one cell (quick picker / keyboard shortcut). */
  const markOne = async (employeeId: string, day: number, next: RosterStatus | null) => {
    const key = dateKey(day);
    if ((statusAt(employeeId, key) ?? null) === next) return;
    setLocal(employeeId, key, next);
    const res = await rosterApi.mark(employeeId, key, next);
    if (!res.success) {
      notify(res.message || "Unable to update attendance", "error");
      load();
    }
  };

  /* ---------- Quick picker: click a cell (no brush) to choose its status directly ---------- */
  const [picker, setPicker] = useState<{ employeeId: string; day: number; top: number; left: number } | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const openPicker = (employeeId: string, day: number, cell: HTMLElement) => {
    const r = cell.getBoundingClientRect();
    const width = 236;
    const left = Math.min(Math.max(r.left + r.width / 2 - width / 2, 8), window.innerWidth - width - 8);
    const top = r.bottom + 220 > window.innerHeight ? r.top - 6 - 132 : r.bottom + 6;
    setPicker({ employeeId, day, top, left });
  };

  useEffect(() => {
    if (!picker) return;
    const close = (e: Event) => {
      if (e instanceof MouseEvent && pickerRef.current?.contains(e.target as Node)) return;
      setPicker(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPicker(null);
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [picker]);

  /* ---------- Brush: pick a status, then click or drag across cells to paint them ---------- */
  const [brush, setBrush] = useState<Brush | null>(null);
  const strokeRef = useRef<{ status: RosterStatus | null; cells: Map<string, { employeeId: string; key: string }> } | null>(null);

  const paint = (employeeId: string, day: number) => {
    const stroke = strokeRef.current;
    if (!stroke) return;
    const key = dateKey(day);
    const id = `${employeeId}|${key}`;
    if (stroke.cells.has(id) || (statusAt(employeeId, key) ?? null) === stroke.status) return;
    stroke.cells.set(id, { employeeId, key });
    setLocal(employeeId, key, stroke.status);
  };

  /** Saves a whole stroke at once — one bulk call per day for a status, individual clears otherwise. */
  const commitStroke = useCallback(async () => {
    const stroke = strokeRef.current;
    strokeRef.current = null;
    if (!stroke || stroke.cells.size === 0) return;
    const cells = [...stroke.cells.values()];
    let results: { success: boolean; message?: string }[];
    if (stroke.status) {
      const byDate = new Map<string, string[]>();
      for (const c of cells) byDate.set(c.key, [...(byDate.get(c.key) ?? []), c.employeeId]);
      const status = stroke.status;
      results = await Promise.all([...byDate.entries()].map(([date, ids]) => rosterApi.bulkMark(ids, date, status)));
    } else {
      results = await Promise.all(cells.map((c) => rosterApi.mark(c.employeeId, c.key, null)));
    }
    const failed = results.find((r) => !r.success);
    if (failed) {
      notify(failed.message || "Some cells couldn't be saved", "error");
      load();
    } else {
      notify(`${cells.length} cell${cells.length === 1 ? "" : "s"} marked ${stroke.status ?? "Unmarked"}`, "success");
    }
  }, [load, notify]);

  useEffect(() => {
    const end = () => void commitStroke();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBrush(null);
    window.addEventListener("mouseup", end);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mouseup", end);
      window.removeEventListener("keydown", onKey);
    };
  }, [commitStroke]);

  const startStroke = (employeeId: string, day: number) => {
    if (!brush) return;
    strokeRef.current = { status: brush === "Clear" ? null : brush, cells: new Map() };
    paint(employeeId, day);
  };

  const markAllPresentToday = async () => {
    if (!grid || !todayInMonth) return;
    setBulking(true);
    try {
      const res = await rosterApi.bulkMark(grid.employees.map((e) => e.id), todayStr(), "Present");
      if (!res.success) return notify(res.message || "Unable to bulk mark", "error");
      notify(res.message || "Marked", "success");
      load();
    } finally {
      setBulking(false);
    }
  };

  const exportCsv = () => {
    if (!grid) return;
    const header = ["Employee Code", "Name", "Department", ...days.map((d) => String(d)), "Present", "Absent", "LOP", "Holiday"];
    const rows = grid.employees.map((e) => {
      const status = (d: number) => e.days[dateKey(d)];
      return [
        e.employeeCode,
        e.fullName,
        e.department || "—",
        ...days.map((d) => (status(d) ? CELL_LETTER[status(d)] : "")),
        String(e.presentCount),
        String(e.absentCount),
        String(e.lopCount),
        String(e.holidayCount),
      ];
    });
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `roster-${MONTH_NAMES[month - 1]}-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const teamSize = grid?.employees.length ?? 0;
  // Holidays aren't working days, so they're left out; LOP counts as a day not attended.
  const workingDayMarks = (grid?.summary.present ?? 0) + (grid?.summary.absent ?? 0) + (grid?.summary.lop ?? 0);
  const attendancePct = workingDayMarks > 0 ? Math.round(((grid?.summary.present ?? 0) / workingDayMarks) * 100) : null;

  return (
    <AdminShell title="Roster">
      <Breadcrumb items={[{ label: "Roster" }]} />
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Roster Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Daily attendance — click a cell to pick a status, or choose a brush and drag across cells.</p>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500"><Users className="w-3.5 h-3.5" /> Team</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{teamSize}</div>
        </div>
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Present (month)</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{grid?.summary.present ?? 0}</div>
        </div>
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-rose-700">Absent (month)</div>
          <div className="text-2xl font-bold text-rose-700 mt-1">{grid?.summary.absent ?? 0}</div>
        </div>
        <div className="rounded-xl bg-orange-50 border border-orange-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-orange-700">LOP (month)</div>
          <div className="text-2xl font-bold text-orange-700 mt-1">{grid?.summary.lop ?? 0}</div>
        </div>
        <div className="rounded-xl bg-violet-50 border border-violet-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-violet-700">Holiday (month)</div>
          <div className="text-2xl font-bold text-violet-700 mt-1">{grid?.summary.holiday ?? 0}</div>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500"><TrendingUp className="w-3.5 h-3.5" /> Attendance</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{attendancePct !== null ? `${attendancePct}%` : "—"}</div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => shiftMonth(-1)} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" onClick={goToday} className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium hover:bg-slate-50">Today</button>
          <button type="button" onClick={() => shiftMonth(1)} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
          <span className="ml-2 text-lg font-bold text-slate-900">{MONTH_NAMES[month - 1]} {year}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              className="pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              placeholder="Search employee…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={markAllPresentToday}
            disabled={!todayInMonth || bulking || teamSize === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed"
            title={todayInMonth ? "Mark every employee shown as Present for today" : "Today isn't in the month you're viewing"}
          >
            <CheckCheck className="w-3.5 h-3.5" /> Mark All Present (Today)
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!grid || teamSize === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Marking mode: quick picker (default) or a status brush for click-and-drag painting */}
      <div className="flex items-center flex-wrap gap-2 mb-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 mr-1">Mark with</span>
        <button
          type="button"
          onClick={() => setBrush(null)}
          aria-pressed={brush === null}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${brush === null ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
        >
          <MousePointerClick className="w-3.5 h-3.5" /> Quick pick
        </button>
        <span className="w-px h-5 bg-slate-200 mx-1" aria-hidden />
        <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Paintbrush className="w-3.5 h-3.5" /> Brush:</span>
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setBrush((b) => (b === s ? null : s))}
            aria-pressed={brush === s}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-shadow ${brush === s ? "border-slate-900 ring-2 ring-slate-900/15 bg-white text-slate-900" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
          >
            <span className={`w-4 h-4 rounded text-[9px] font-bold flex items-center justify-center ${CELL_STYLES[s]}`}>{CELL_LETTER[s]}</span>
            {s}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setBrush((b) => (b === "Clear" ? null : "Clear"))}
          aria-pressed={brush === "Clear"}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${brush === "Clear" ? "border-slate-900 ring-2 ring-slate-900/15 bg-white text-slate-900" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
        >
          <Eraser className="w-3.5 h-3.5" /> Clear
        </button>
        <span className="text-xs text-slate-400 ml-auto">
          {brush
            ? `Click or drag across cells to paint ${brush === "Clear" ? "them unmarked" : brush} · Esc to stop`
            : "Click a cell to choose · or focus it and press P / A / L / H, Delete to clear"}
        </span>
      </div>

      {/* Grid */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className={`text-sm border-collapse ${brush ? "select-none" : ""}`}>
            <thead>
              <tr className="text-left text-xs font-semibold text-slate-500 uppercase">
                <th className="sticky left-0 z-10 bg-slate-50 border-b border-r border-slate-200 px-3 py-2 min-w-[200px]">Employee</th>
                {days.map((d) => (
                  <th
                    key={d}
                    className={`border-b border-slate-200 text-center w-9 px-0 py-2 ${isToday(d) ? "bg-blue-50 text-blue-700" : isWeekend(d) ? "bg-slate-50" : "bg-slate-50"}`}
                  >
                    {d}
                  </th>
                ))}
                <th className="border-b border-l border-slate-200 px-3 py-2 text-center bg-slate-50 min-w-[52px]" title="Present">P</th>
                <th className="border-b border-slate-200 px-3 py-2 text-center bg-slate-50 min-w-[52px]" title="Absent">A</th>
                <th className="border-b border-slate-200 px-3 py-2 text-center bg-slate-50 min-w-[52px]" title="LOP (loss of pay)">L</th>
                <th className="border-b border-slate-200 px-3 py-2 text-center bg-slate-50 min-w-[52px]" title="Holiday">H</th>
              </tr>
            </thead>
            <tbody>
              {grid?.employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/60">
                  <td className="sticky left-0 z-10 bg-white border-r border-b border-slate-100 px-3 py-2">
                    <div className="font-semibold text-slate-800 truncate max-w-[180px]">{emp.fullName}</div>
                    <div className="text-xs text-slate-400">{emp.employeeCode}{emp.department ? ` · ${emp.department}` : ""}</div>
                  </td>
                  {days.map((d) => {
                    const key = dateKey(d);
                    const status = emp.days[key];
                    const variant = status ?? (isWeekend(d) ? "Weekend" : "Unmarked");
                    return (
                      <td key={d} className="border-b border-slate-100 text-center p-0.5">
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            if (!brush || e.button !== 0) return;
                            e.preventDefault();
                            startStroke(emp.id, d);
                          }}
                          onMouseEnter={() => paint(emp.id, d)}
                          onClick={(e) => {
                            if (!brush) openPicker(emp.id, d, e.currentTarget);
                          }}
                          onKeyDown={(e) => {
                            const k = e.key.toLowerCase();
                            if (!(k in KEY_TO_STATUS)) return;
                            e.preventDefault();
                            void markOne(emp.id, d, KEY_TO_STATUS[k]);
                          }}
                          className={`w-7 h-7 rounded-md text-[10px] font-bold flex items-center justify-center mx-auto transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${CELL_STYLES[variant]} ${isToday(d) ? "ring-2 ring-blue-400" : ""} ${picker?.employeeId === emp.id && picker.day === d ? "ring-2 ring-slate-900" : ""} ${brush ? "cursor-crosshair" : ""}`}
                          title={`${emp.fullName} — ${MONTH_NAMES[month - 1]} ${d}: ${status ? STATUS_LABEL[status] : "Unmarked"}`}
                          aria-label={`${emp.fullName}, ${MONTH_NAMES[month - 1]} ${d}: ${status ? STATUS_LABEL[status] : "Unmarked"}`}
                        >
                          {status ? CELL_LETTER[status] : ""}
                        </button>
                      </td>
                    );
                  })}
                  <td className="border-b border-l border-slate-100 text-center font-semibold text-emerald-600">{emp.presentCount}</td>
                  <td className="border-b border-slate-100 text-center font-semibold text-rose-600">{emp.absentCount}</td>
                  <td className="border-b border-slate-100 text-center font-semibold text-orange-600">{emp.lopCount}</td>
                  <td className="border-b border-slate-100 text-center font-semibold text-violet-600">{emp.holidayCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && grid?.employees.length === 0 && (
          <p className="text-center py-10 text-sm text-slate-500">No active employees match this search.</p>
        )}
        {loading && <p className="text-center py-10 text-sm text-slate-500">Loading…</p>}
      </div>

      <div className="flex items-center flex-wrap gap-x-4 gap-y-2 mt-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> P · Present</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-rose-500 inline-block" /> A · Absent</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-orange-500 inline-block" /> L · LOP (loss of pay)</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-violet-500 inline-block" /> H · Holiday</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-slate-100 border border-slate-200 inline-block" /> Unmarked</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-slate-50 border border-slate-200 inline-block" /> Sunday</span>
        <span>Attendance % leaves out holidays.</span>
      </div>

      {/* Quick picker — one click sets the status directly */}
      {picker && (() => {
        const emp = grid?.employees.find((e) => e.id === picker.employeeId);
        const current = emp?.days[dateKey(picker.day)];
        const choose = (next: RosterStatus | null) => {
          setPicker(null);
          void markOne(picker.employeeId, picker.day, next);
        };
        return (
          <div
            ref={pickerRef}
            role="dialog"
            aria-label="Set attendance"
            style={{ position: "fixed", top: picker.top, left: picker.left, width: 236 }}
            className="z-[200] rounded-xl bg-white border border-slate-200 shadow-xl p-2"
          >
            <div className="px-1.5 pb-1.5 text-xs font-semibold text-slate-700 truncate">
              {emp?.fullName} · {picker.day} {MONTH_NAMES[month - 1].slice(0, 3)}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => choose(s)}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-left border ${current === s ? "border-slate-900 bg-slate-50" : "border-slate-100 hover:bg-slate-50"}`}
                >
                  <span className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center ${CELL_STYLES[s]}`}>{CELL_LETTER[s]}</span>
                  <span className="text-slate-700">{s}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => choose(null)}
              disabled={!current}
              className="mt-1.5 w-full flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 disabled:opacity-40"
            >
              <Eraser className="w-3.5 h-3.5" /> Clear (unmarked)
            </button>
          </div>
        );
      })()}
    </AdminShell>
  );
}
