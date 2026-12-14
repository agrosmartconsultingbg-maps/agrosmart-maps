"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { planTitle, type PlanProgress } from "@/components/plan-bar";
import type { ReportRow } from "@/components/farm-diary";
import { online, readCache, saveCache } from "@/lib/offline";

const TABS = [
  { id: "plans", label: "История на плановете" },
  { id: "treatments", label: "История обработки" },
  { id: "history", label: "Всички записи" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function bgDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("bg-BG");
}

function textOf(parts: Array<string | number | null | undefined>) {
  return parts.filter((part) => part != null && part !== "").join(" ").toLowerCase();
}

export function HistoryPage({
  clientId,
  season,
  plans,
  fields,
  initialQuery = "",
  onClose,
}: {
  clientId: string;
  season: string;
  plans: PlanProgress[];
  fields: GeoJSON.FeatureCollection | null;
  initialQuery?: string;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<TabId>("treatments");
  const [query, setQuery] = useState(initialQuery);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [stopped, setStopped] = useState<PlanProgress[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const key = `year:${clientId}:${season}`;
    const cached = readCache<ReportRow[]>(key) ?? [];
    if (!supabase || !online() || !season) {
      setRows(cached);
      return;
    }
    void supabase.rpc("year_report", { p_client_id: clientId, p_season: season }).then(({ data, error: reportError }) => {
      if (reportError || !data) {
        setRows(cached);
        setError(reportError?.message ?? "");
        return;
      }
      saveCache(key, data);
      setRows(data as ReportRow[]);
      setError("");
    });
  }, [clientId, season]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !online()) return;
    void supabase.rpc("list_stopped_plans", { p_client_id: clientId, p_season: season || null }).then(({ data, error: loadError }) => {
      if (loadError || !data) return;
      setStopped((data as PlanProgress[]).map((plan) => ({ ...plan, blocks: Array.isArray(plan.blocks) ? plan.blocks : [] })));
    });
  }, [clientId, season]);

  const cropByField = useMemo(() => {
    const map = new Map<string, string>();
    for (const feature of fields?.features ?? []) {
      const id = String(feature.properties?.field_id ?? feature.id ?? "");
      if (id) map.set(id, String(feature.properties?.crop || ""));
    }
    return map;
  }, [fields]);

  const needle = query.trim().toLowerCase();
  const matches = (text: string) => !needle || text.includes(needle);

  const planRows = [...stopped, ...plans].filter((plan) => {
    const blocks = plan.blocks ?? [];
    return matches(textOf([
      planTitle(plan),
      plan.operation_type,
      plan.product,
      ...blocks.flatMap((block) => [block.local_name, block.name, cropByField.get(String(block.field_id))]),
    ]));
  });

  const byDate = (left: ReportRow, right: ReportRow) => String(right.event_date ?? "").localeCompare(String(left.event_date ?? ""));
  const treatmentRows = rows.filter((row) => row.kind === "treatment" && matches(textOf([
    row.crop, row.detail, row.product, row.local_name, row.block, row.who, row.variety, row.norm,
  ]))).sort(byDate);

  const historyRows = rows.filter((row) => matches(textOf([
    row.kind, row.crop, row.detail, row.product, row.local_name, row.block, row.who,
    row.observation, row.recommendation, row.variety, row.notes,
  ]))).sort(byDate);

  const shown = tab === "plans" ? planRows.length : tab === "treatments" ? treatmentRows.length : historyRows.length;

  return (
    <div className="mx-overlay z-[720]">
      <div className="mx-overlay-header" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}>
        <button className="mx-btn" type="button" onClick={onClose}>Назад</button>
        <h2 className="min-w-0 truncate text-base font-semibold">История{season ? ` · ${season}` : ""}</h2>
        <span className="w-14 text-right text-xs mx-muted">{shown}</span>
      </div>

      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <label className="relative flex items-center">
          <span className="sr-only">Търси в историята</span>
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--mx-muted)]" aria-hidden />
          <input
            type="search"
            className="mx-input h-10 pl-9"
            placeholder="Търси по култура, обработка, нива, препарат"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div role="tablist" aria-label="Видове история" className="flex flex-wrap gap-2">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? "mx-tool mx-tool-primary" : "mx-tool"}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error ? <p className="text-sm text-[var(--mx-danger)]">{error}</p> : null}

        {tab === "plans" ? (
          planRows.length === 0 ? <p className="text-sm mx-muted">Няма план за това търсене.</p> : (
            <ul className="space-y-3">
              {planRows.map((plan) => {
                const planned = Math.round((Number(plan.planned_dka) || 0) * 100) / 100;
                const done = Math.round(Math.max(0, Number(plan.done_dka) || 0) * 100) / 100;
                const blocks = plan.blocks ?? [];
                return (
                  <li key={plan.id} className="mx-card px-4 py-3 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-semibold">{planTitle(plan)}{stopped.some((item) => item.id === plan.id) ? " · прекратен" : ""}</h3>
                      <span className="shrink-0 tabular-nums mx-muted">{done} / {planned} дка · {planned ? Math.round((done / planned) * 100) : 0}%</span>
                    </div>
                    <p className="mt-1 text-xs mx-muted">{plan.operation_type}</p>
                    {blocks.length > 0 ? (
                      <ul className="mt-2 divide-y divide-[var(--mx-line)]">
                        {blocks.map((block) => (
                          <li key={block.field_id} className="flex items-baseline justify-between gap-3 py-1.5">
                            <span className="min-w-0 truncate">{block.local_name || block.name || "Нива"}</span>
                            <span className="shrink-0 text-xs mx-muted">{cropByField.get(String(block.field_id)) || ""} · {block.area_dka} дка</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )
        ) : null}

        {tab === "treatments" ? (
          treatmentRows.length === 0 ? <p className="text-sm mx-muted">Няма обработка за това търсене.</p> : (
            <ul className="space-y-3">
              {treatmentRows.map((row, index) => (
                <li key={`${row.block}-${row.event_date}-${index}`} className="mx-card px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-medium">{bgDate(row.event_date)}</span>
                    <span>{row.local_name || row.block}</span>
                    <span className="mx-muted">{row.area_dka != null ? `${row.area_dka} дка` : ""}</span>
                    {row.crop ? <span className="mx-muted">{row.crop}</span> : null}
                  </div>
                  <p className="mt-1">{[row.detail, row.product, row.norm].filter(Boolean).join(" · ") || "Обработка"}</p>
                  {row.who ? <p className="mt-1 text-xs mx-muted">{row.who}</p> : null}
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === "history" ? (
          historyRows.length === 0 ? <p className="text-sm mx-muted">Няма запис за това търсене.</p> : (
            <ul className="space-y-3">
              {historyRows.map((row, index) => (
                <li key={`${row.kind}-${row.block}-${row.event_date}-${index}`} className="mx-card px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-medium">{bgDate(row.event_date)}</span>
                    <span>{row.local_name || row.block}</span>
                    {row.crop ? <span className="mx-muted">{row.crop}</span> : null}
                    <span className="mx-badge">{row.kind === "treatment" ? "Обработка" : row.kind === "visit" ? "Визита" : row.kind === "soil" ? "Анализ" : "Култура"}</span>
                  </div>
                  <p className="mt-1">{[row.detail, row.product, row.observation, row.recommendation].filter(Boolean).join(" · ")}</p>
                  {row.who ? <p className="mt-1 text-xs mx-muted">{row.who}</p> : null}
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>
    </div>
  );
}
