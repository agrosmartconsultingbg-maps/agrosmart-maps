"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, ClipboardList, History, Layers, LogOut, Package, Search, Sprout, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { FieldHistoryPanel } from "@/components/field-history-panel";
import { FieldFilters } from "@/components/field-filters";
import { FieldList, FieldSwatch } from "@/components/field-list";
import { WarehousePanel } from "@/components/warehouse-panel";
import { OfflineBanner } from "@/components/offline-banner";
import { downloadReport, downloadYearReport } from "@/lib/report";
import { fieldId, filterFields, historyText, nextSeason, planIndex, searchKey, uniqueValues, type FieldSearchIndex } from "@/lib/field-filter";
import { CropBar } from "@/components/crop-bar";
import { PlanBar, fieldProgress, planTitle, type PlanProgress } from "@/components/plan-bar";
import { PlanPanel, planBlockOptions } from "@/components/plan-panel";
import { MobileSheet } from "@/components/mobile-sheet";
import { ThemeSwitch } from "@/components/map-theme-switch";
import { useMapTheme } from "@/lib/map-theme";
import { readCache, saveCache, online } from "@/lib/offline";
import { warmHistories } from "@/lib/field-cache";
import { FarmDiary, type ReportRow } from "@/components/farm-diary";
import { HistoryPage } from "@/components/history-page";
import type { FieldCollection } from "@/types/fields";

type SelectedField = { id: string; name: string; areaDka: number | null };
type ActivityRow = {
  id: string;
  created_at: string;
  summary: string;
  who: string;
  block: string | null;
  client_id?: string | null;
};

function dayLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const same = (left: Date, right: Date) => left.toDateString() === right.toDateString();
  if (same(date, today)) return "Днес";
  if (same(date, yesterday)) return "Вчера";
  return date.toLocaleDateString("bg-BG");
}

function ActivityList({ groups, total, onOpen }: { groups: Record<string, ActivityRow[]>; total: number; onOpen: (item: ActivityRow) => void }) {
  if (total === 0) return <p className="text-sm mx-muted">Още няма записи.</p>;
  return (
    <>
      {Object.entries(groups).map(([day, items]) => (
        <section key={day} className="mt-4 first:mt-0">
          <h3 className="text-xs font-medium uppercase tracking-wide mx-muted">{day}</h3>
          <ul className="mt-1 divide-y divide-[var(--mx-line)]">
            {items.map((item) => (
              <li key={item.id}>
                <button className="mx-row flex-col items-stretch py-2 disabled:cursor-default" type="button" disabled={!item.block} onClick={() => onOpen(item)}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold">{item.who}</span>
                    <span className="text-xs mx-muted tabular-nums">{new Date(item.created_at).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                  <span className="text-sm mx-muted">{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export default function MapPage() {
  const router = useRouter();
  const [theme, setTheme] = useMapTheme();
  const [ready, setReady] = useState(false);
  const [fields, setFields] = useState<FieldCollection | null>(null);
  const [selected, setSelected] = useState<SelectedField | null>(null);
  const [clientId, setClientId] = useState("");
  const [query, setQuery] = useState("");
  const [crop, setCrop] = useState("");
  const [year, setYear] = useState("");
  const [extraYears, setExtraYears] = useState<string[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [menuTab, setMenuTab] = useState<"fields" | "farm">("fields");
  const [mobile, setMobile] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [diary, setDiary] = useState<ReportRow[] | null>(null);
  const [warehouse, setWarehouse] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [plans, setPlans] = useState<PlanProgress[]>([]);
  const [planId, setPlanId] = useState("");
  const [diaryFile, setDiaryFile] = useState<"farm" | "year">("farm");
  const [historyIndex, setHistoryIndex] = useState<FieldSearchIndex>({});
  const filtered = filterFields(fields?.geojson ?? null, query, crop, year, [historyIndex, planIndex(plans, year)]);
  const activePlan = plans.find((plan) => plan.id === planId);
  const planName = activePlan ? planTitle(activePlan) : "";
  const planIds = new Set((activePlan?.blocks ?? []).map((block) => String(block.field_id)));
  const listed = activePlan
    ? { type: "FeatureCollection" as const, features: filtered.features.filter((feature) => planIds.has(String(feature.properties?.field_id ?? feature.id ?? ""))) }
    : filtered;
  const planSteps = Object.fromEntries((activePlan?.blocks ?? []).map((block) => [String(block.field_id), fieldProgress(block)]));
  const matches = filtered.features.slice(0, 30);
  function pickCrop(value: string) {
    setCrop(value);
    if (value) setPlanId("");
  }
  function pickPlan(id: string) {
    setPlanId(id);
    if (id) setCrop("");
  }
  async function indexOperations(text: string) {
    const supabase = getSupabaseBrowserClient();
    if (!text.trim() || !supabase || !online()) return;
    const missing = (fields?.geojson?.features ?? [])
      .map(fieldId)
      .filter((id) => id && !(searchKey(year, id) in historyIndex));
    const loaded: FieldSearchIndex = {};
    for (let start = 0; start < missing.length; start += 6) {
      await Promise.all(
        missing.slice(start, start + 6).map(async (id) => {
          const { data, error } = await supabase.rpc("field_history", { p_field_id: id, p_season: year || null });
          if (!error && data) loaded[searchKey(year, id)] = historyText(data);
        }),
      );
    }
    if (Object.keys(loaded).length > 0) setHistoryIndex((current) => ({ ...current, ...loaded }));
  }
  const groups = activity.reduce<Record<string, ActivityRow[]>>((acc, item) => {
    const key = dayLabel(item.created_at);
    acc[key] = acc[key] ?? [];
    acc[key].push(item);
    return acc;
  }, {});

  async function loadFields(farmId = clientId, season = year) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("my_fields_geojson", {
      p_client_id: farmId || null,
      p_season: season || null,
    });
    let geojson = data as GeoJSON.FeatureCollection | null;
    if (loadError || !geojson) {
      const cached = readCache<GeoJSON.FeatureCollection>("my-fields");
      if (!cached) { setError("Няма запазени ниви. Отвори веднъж с интернет, докато си в стопанството."); return; }
      geojson = cached;
      setError("Офлайн. Показвам запазените ниви.");
    } else {
      saveCache("my-fields", geojson);
      const ids = geojson.features.map((feature) => String(feature.properties?.field_id ?? "")).filter(Boolean);
      void warmHistories(ids, season);
      if (farmId && season) {
        void supabase.rpc("year_report", { p_client_id: farmId, p_season: season }).then(({ data: report }) => {
          if (report) saveCache(`year:${farmId}:${season}`, report);
        });
      }
      if (farmId) {
        void supabase.rpc("farm_report", { p_client_id: farmId }).then(({ data: report }) => {
          if (report) saveCache(`report:${farmId}`, report);
        });
      }
      setError("");
    }
    setFields({
      geojson,
      blocks: geojson.features.map((feature) => ({
        name: String(feature.properties?.block_name ?? "Блок"),
        areaDka: Number(feature.properties?.area_dka ?? 0),
      })),
    });
    setSelected((current) => {
      if (!current) return current;
      const feature = geojson.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === current.id);
      return feature ? { ...current, areaDka: Number(feature.properties?.area_dka ?? current.areaDka) } : current;
    });
  }

  function fieldFromBlock(name: string | null) {
    if (!name || !fields) return null;
    const feature = fields.geojson.features.find((item) => {
      const block = String(item.properties?.block_name ?? "");
      const local = String(item.properties?.local_name ?? "");
      return block === name || local === name;
    });
    if (!feature) return null;
    return {
      id: String(feature.properties?.field_id ?? feature.id ?? ""),
      name: String(feature.properties?.block_name ?? name),
      areaDka: Number(feature.properties?.area_dka ?? 0),
    };
  }

  function openRecord(item: ActivityRow) {
    const field = fieldFromBlock(item.block);
    if (!field) return;
    setSelected(field);
    setMenu(false);
    setSheetOpen(true);
  }

  async function loadActivity() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: activityError } = await supabase.rpc("recent_activity");
    if (activityError || !data) {
      const cached = readCache<ActivityRow[]>("activity");
      if (cached) setActivity(cached);
      return;
    }
    saveCache("activity", data);
    setActivity(data as ActivityRow[]);
  }

  async function loadPlans(farmId = clientId, season = year) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !farmId) return;
    const { data } = await supabase.rpc("list_plans", { p_client_id: farmId, p_season: season || null });
    setPlans(((data ?? []) as PlanProgress[]).map((plan) => ({ ...plan, blocks: Array.isArray(plan.blocks) ? plan.blocks : [] })));
  }

  async function stopPlan() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !planId) return;
    if (!confirm("Да прекратя плана? Маха се от лентата и отива в историята с досегашното изпълнение.")) return;
    const { error: saveError } = await supabase.rpc("stop_plan", { p_id: planId });
    if (saveError) { setError(saveError.message); return; }
    setPlanId("");
    await loadPlans();
  }

  async function dropPlanField(fieldId: string) {
    if (!planId) return;
    if (!confirm("Да махна тази нива от плана?")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("remove_plan_block", { p_plan_id: planId, p_field_id: fieldId });
    if (saveError) { setError(saveError.message); return; }
    await loadPlans();
  }

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      router.replace("/");
      return;
    }
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) {
        router.replace("/");
        return;
      }
      const { data: role } = await supabase.rpc("my_role");
      if (role === "admin") {
        router.replace("/admin");
        return;
      }
      const { data: clients } = await supabase.rpc("my_clients");
      const first = ((clients ?? []) as { id: string }[])[0];
      let farmId = "";
      let season = "";
      if (first) {
        farmId = first.id;
        setClientId(farmId);
        const { data: seasons } = await supabase.rpc("list_seasons", { p_client_id: farmId });
        const list = ((seasons ?? []) as { season: string }[]).map((item) => item.season).sort();
        setExtraYears(list);
        season = list.at(-1) ?? "";
        if (season) setYear(season);
      }
      await loadFields(farmId, season);
      await loadActivity();
      setReady(true);
    });
  }, [router]);

  useEffect(() => {
    if (!ready || !clientId) return;
    void loadPlans(clientId, year);
  }, [ready, clientId, year]);

  async function createYear() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !clientId) return;
    const name = prompt("Година за планове", nextSeason([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")]));
    if (!name) return;
    const { error: saveError } = await supabase.rpc("add_season", { p_client_id: clientId, p_season: name });
    if (saveError) { setError(saveError.message); return; }
    setExtraYears((current) => [...new Set([...current, name])]);
    setYear(name);
    await loadFields(clientId, name);
  }

  async function signOut() {
    await getSupabaseBrowserClient()?.auth.signOut();
    router.replace("/");
  }

  async function deleteYear() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !clientId || !year) return;
    if (!confirm(`Да изтрия година ${year}? Махат се плановете, обработките и визитите за нея.`)) return;
    const removed = year;
    const { error: saveError } = await supabase.rpc("delete_season", { p_client_id: clientId, p_season: removed });
    if (saveError) { setError(saveError.message); return; }
    const { data: seasons } = await supabase.rpc("list_seasons", { p_client_id: clientId });
    const next = ((seasons ?? []) as { season: string }[]).map((item) => item.season).sort().at(-1) ?? "";
    setYear(next);
    await loadFields(clientId, next);
  }

  async function exportYear() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !clientId || !year) return;
    const { data, error: reportError } = await supabase.rpc("year_report", { p_client_id: clientId, p_season: year });
    if (reportError) { setError(reportError.message); return; }
    downloadYearReport(`godina-${year}.csv`, (data ?? []) as Record<string, string | number | null>[]);
  }

  async function openDiary() {
    const supabase = getSupabaseBrowserClient();
    const reportClient = clientId || activity[0]?.client_id;
    if (!reportClient) return;
    const cached = readCache<ReportRow[]>(`report:${reportClient}`);
    if (!supabase || !online()) {
      setDiaryFile("farm");
      setDiary(cached ?? []);
      setMenu(false);
      return;
    }
    const { data, error: reportError } = await supabase.rpc("farm_report", { p_client_id: reportClient });
    if (reportError || !data) {
      if (cached) { setDiaryFile("farm"); setDiary(cached); setMenu(false); return; }
      setError(reportError?.message ?? "Няма отчет");
      return;
    }
    saveCache(`report:${reportClient}`, data);
    setDiaryFile("farm");
    setDiary(data as ReportRow[]);
    setMenu(false);
  }

  async function openYear() {
    const supabase = getSupabaseBrowserClient();
    if (!clientId || !year) return;
    const key = `year:${clientId}:${year}`;
    const cached = readCache<ReportRow[]>(key);
    if (!supabase || !online()) {
      setDiaryFile("year");
      setDiary(cached ?? []);
      setMenu(false);
      return;
    }
    const { data, error: reportError } = await supabase.rpc("year_report", { p_client_id: clientId, p_season: year });
    if (reportError || !data) {
      if (cached) { setDiaryFile("year"); setDiary(cached); setMenu(false); return; }
      setError(reportError?.message ?? "Няма записки за годината");
      return;
    }
    saveCache(key, data);
    setDiaryFile("year");
    setDiary(data as ReportRow[]);
    setMenu(false);
  }

  if (!ready) return <main className="p-6 text-sm">Зареждам...</main>;

  const seasonOptions = [...new Set([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")])].sort();
  const cropOptions = uniqueValues(fields?.geojson ?? null, "crop");
  const barData = filterFields(fields?.geojson ?? null, "", "", year);
  const siblings = planBlockOptions(fields?.geojson ?? null);
  const activeFilter = Boolean(crop || planId);
  const selectedTitle = selected
    ? String(filtered.features.find((feature) => String(feature.properties?.field_id ?? feature.id ?? "") === selected.id)?.properties?.local_name || selected.name)
    : "";
  const closeSelection = () => { setSelected(null); setSheetOpen(false); };
  const onMapSelect = (field: SelectedField | null) => { setSelected(field); setSheetOpen(Boolean(field)); };
  const refreshAfterSave = () => { void loadActivity(); void loadFields(); void loadPlans(); };
  const filterProps = {
    query,
    crop,
    year,
    crops: cropOptions,
    years: seasonOptions,
    onQuery: setQuery,
    onCrop: pickCrop,
    onYear: (value: string) => { setPlanId(""); setYear(value); void loadFields(clientId, value); },
    onNewYear: () => void createYear(),
    onDeleteYear: () => void deleteYear(),
    onExportYear: () => void openYear(),
  };

  return (
    <main data-theme={theme} className="map-app fixed inset-0 overflow-hidden">
      <header className="fixed inset-x-0 top-0 z-[600] px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] lg:hidden">
        <h1 className="sr-only">Моите ниви</h1>
        <div className="mx-glass flex h-14 items-center gap-2 rounded-2xl px-1.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--mx-accent)] text-[var(--mx-accent-ink)]" aria-hidden>
            <Sprout className="h-5 w-5" />
          </span>
          <label className="relative flex min-w-0 flex-1 items-center">
            <span className="sr-only">Търси нива</span>
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--mx-muted)]" aria-hidden />
            <input type="search" className="mx-input h-10 pl-9" placeholder="Търси нива, култура, операция, препарат" value={query} onChange={(event) => { setQuery(event.target.value); void indexOperations(event.target.value); }} />
          </label>
          <button type="button" className="mx-btn mx-btn-icon relative shrink-0" aria-label="Слоеве и меню" onClick={() => setMenu(true)}>
            <Layers className="h-5 w-5" aria-hidden />
            {activeFilter ? <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-[var(--mx-amber)] ring-2 ring-[var(--mx-card)]" aria-hidden /> : null}
          </button>
        </div>
        <div className="mt-2">
          <OfflineBanner />
        </div>
      </header>

      <div className="fixed inset-0 lg:hidden" style={{ "--sheet": selected ? "7.5rem" : "0px" } as React.CSSProperties}>
        {mobile ? <FieldMap tall floating data={filtered} highlightId={selected?.id} clientId={clientId} onSelect={onMapSelect} onChanged={() => void loadFields()} /> : null}
        {error ? <p role="alert" className="mx-glass absolute left-3 right-3 top-[calc(4.75rem+env(safe-area-inset-top))] z-[520] rounded-xl px-3 py-2 text-sm">{error}</p> : null}
        {selected ? (
          <MobileSheet
            open={sheetOpen}
            onOpen={() => setSheetOpen(true)}
            onClose={() => setSheetOpen(false)}
            title={`${selectedTitle} · ${selected.areaDka ?? "?"} дка`}
            onClear={closeSelection}
          >
            <FieldHistoryPanel fieldId={selected.id} name={selected.name} areaDka={selected.areaDka} season={year} siblings={siblings} onClose={closeSelection} onSaved={refreshAfterSave} onOpenHistory={() => { setHistoryQuery(selectedTitle || selected.name); setHistoryOpen(true); }} />
          </MobileSheet>
        ) : null}
      </div>

      {query.trim() && mobile ? (
        <div className="mx-glass fixed inset-x-2 top-[calc(4.75rem+env(safe-area-inset-top))] z-[640] max-h-64 overflow-auto rounded-2xl lg:hidden">
          {matches.length === 0 ? <p className="px-4 py-3 text-sm mx-muted">Няма такава нива.</p> : null}
          <ul className="divide-y divide-[var(--mx-line)]">
            {matches.map((feature) => {
              const id = String(feature.properties?.field_id ?? feature.id ?? "");
              const name = String(feature.properties?.local_name || feature.properties?.block_name);
              return (
                <li key={id}>
                  <button className="mx-row px-4 py-3" type="button" onClick={() => { setSelected({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setSheetOpen(true); setQuery(""); }}>
                    <FieldSwatch color={String(feature.properties?.color || "")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{name}</span>
                      <span className="block text-xs mx-muted">{String(feature.properties?.crop || "Неопределено")}</span>
                    </span>
                    <span className="shrink-0 text-sm tabular-nums">{String(feature.properties?.area_dka ?? "")} дка</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {menu ? (
        <div className="fixed inset-0 z-[700] bg-black/40 lg:hidden" onClick={() => setMenu(false)}>
          <div role="dialog" aria-modal="true" aria-label="Слоеве и меню" className="mx-sheet flex h-full w-[min(22rem,100vw)] flex-col overflow-hidden" onClick={(event) => event.stopPropagation()}>
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--mx-line)] px-4 py-3">
              <h2 className="text-base font-semibold">Слоеве и меню</h2>
              <button type="button" className="mx-btn mx-btn-quiet mx-btn-icon" aria-label="Затвори менюто" onClick={() => setMenu(false)}>
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <div role="tablist" aria-label="Раздели от менюто" className="grid shrink-0 grid-cols-2 border-b border-[var(--mx-line)] px-2">
              <button type="button" role="tab" aria-selected={menuTab === "fields"} className="mx-tab" onClick={() => setMenuTab("fields")}>Ниви</button>
              <button type="button" role="tab" aria-selected={menuTab === "farm"} className="mx-tab" onClick={() => setMenuTab("farm")}>Стопанство</button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {menuTab === "fields" ? (
                <div className="space-y-4 p-4">
                  <section aria-label="Тема на картата" className="space-y-2">
                    <h3 className="text-xs font-medium uppercase tracking-wide mx-muted">Тема</h3>
                    <ThemeSwitch theme={theme} onChange={setTheme} />
                  </section>
                  <section aria-label="Култури и планове" className="space-y-2">
                    <h3 className="text-xs font-medium uppercase tracking-wide mx-muted">Култури и планове</h3>
                    <CropBar data={barData} crop={crop} onCrop={pickCrop} />
                    <PlanBar plans={plans} planId={planId} onPlan={pickPlan} />
                  </section>
                  <FieldFilters {...filterProps} hideActions hideSearch />
                  <div className="flex flex-wrap gap-2">
                    <button className="mx-btn px-3 text-xs" type="button" onClick={() => void createYear()}>Нова година</button>
                    <button className="mx-btn px-3 text-xs" type="button" onClick={() => void openYear()} disabled={!year}>Годината</button>
                    <button className="mx-btn mx-btn-danger px-3 text-xs" type="button" onClick={() => void deleteYear()} disabled={!year}>Изтрий година</button>
                  </div>
                  <div className="h-[24rem]">
                    <FieldList data={listed} crop={crop} plan={planName} progress={planSteps} selectedId={selected?.id} onSelect={(field) => { setSelected(field); setSheetOpen(true); setMenu(false); }} onRemove={planId ? (id) => void dropPlanField(id) : undefined} onStop={planId ? () => void stopPlan() : undefined} />
                  </div>
                </div>
              ) : (
                <div className="space-y-5 p-4">
                  <div className="grid grid-cols-2 gap-2">
                    <button className="mx-btn" type="button" onClick={() => { setPlansOpen(true); setMenu(false); }}>
                      <ClipboardList className="h-4 w-4" aria-hidden />
                      Планове
                    </button>
                    <button className="mx-btn" type="button" onClick={() => { setWarehouse(true); setMenu(false); }}>
                      <Package className="h-4 w-4" aria-hidden />
                      Склад
                    </button>
                    <button className="mx-btn" type="button" onClick={() => { setHistoryQuery(""); setHistoryOpen(true); setMenu(false); }}>
                      <History className="h-4 w-4" aria-hidden />
                      История
                    </button>
                  </div>
                  <button className="mx-btn mx-btn-primary w-full" type="button" onClick={() => void openDiary()}>
                    <BookOpen className="h-4 w-4" aria-hidden />
                    Дневник на стопанството
                  </button>
                  <section aria-labelledby="activity-title">
                    <h2 id="activity-title" className="text-sm font-semibold">История на стопанството</h2>
                    <div className="mt-2">
                      <ActivityList groups={groups} total={activity.length} onOpen={openRecord} />
                    </div>
                  </section>
                  <p className="text-xs mx-muted">За икона на началния екран: на iPhone Сподели → Добави към началния екран. На Android менюто на браузъра → Добави към началния екран.</p>
                  <button className="mx-btn mx-btn-danger w-full" type="button" onClick={() => void signOut()}>
                    <LogOut className="h-4 w-4" aria-hidden />
                    Изход
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {warehouse && clientId ? <WarehousePanel clientId={clientId} onClose={() => setWarehouse(false)} /> : null}
      {plansOpen && clientId ? <PlanPanel clientId={clientId} season={year} blocks={siblings} plans={plans} onClose={() => setPlansOpen(false)} onSaved={() => void loadPlans()} /> : null}
      {historyOpen && clientId ? <HistoryPage clientId={clientId} season={year} plans={plans} fields={fields?.geojson ?? null} initialQuery={historyQuery} onClose={() => setHistoryOpen(false)} /> : null}
      {diary ? <FarmDiary rows={diary} onClose={() => setDiary(null)} onDownload={() => diaryFile === "year" ? downloadYearReport(`godina-${year}.csv`, diary as Record<string, string | number | null>[]) : downloadReport("otchet.csv", diary as Record<string, string | number | null>[])} /> : null}

      <div className="hidden lg:absolute lg:inset-0 lg:flex lg:flex-col lg:gap-3 lg:p-3">
        <header className="mx-glass relative z-[600] shrink-0 space-y-2 rounded-2xl px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex shrink-0 items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--mx-accent)] text-[var(--mx-accent-ink)]" aria-hidden>
                <Sprout className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] mx-muted">Агро Смарт Консултинг</p>
                <h1 className="text-base font-semibold">Моите ниви</h1>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <PlanBar plans={plans} planId={planId} onPlan={pickPlan} />
            </div>
            <nav aria-label="Действия" className="flex shrink-0 items-center gap-1.5">
              <button className="mx-btn" type="button" onClick={() => setPlansOpen(true)}>
                <ClipboardList className="h-4 w-4" aria-hidden />
                Планове
              </button>
              <button className="mx-btn" type="button" onClick={() => setWarehouse(true)}>
                <Package className="h-4 w-4" aria-hidden />
                Склад
              </button>
              <button className="mx-btn" type="button" onClick={() => { setHistoryQuery(""); setHistoryOpen(true); }}>
                <History className="h-4 w-4" aria-hidden />
                История
              </button>
              <button className="mx-btn" type="button" onClick={() => void openDiary()}>
                <BookOpen className="h-4 w-4" aria-hidden />
                Отчет
              </button>
              <ThemeSwitch theme={theme} onChange={setTheme} compact />
              <button className="mx-btn mx-btn-quiet mx-btn-icon" type="button" aria-label="Изход" title="Изход" onClick={() => void signOut()}>
                <LogOut className="h-4 w-4" aria-hidden />
              </button>
            </nav>
          </div>
          <div className="border-t border-[var(--mx-line)] pt-1">
            <CropBar data={barData} crop={crop} onCrop={pickCrop} />
          </div>
        </header>

        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0 overflow-hidden rounded-2xl">
            {!mobile ? <FieldMap floating data={filtered} highlightId={selected?.id} clientId={clientId} onSelect={onMapSelect} onChanged={() => void loadFields()} /> : null}
          </div>

        <aside className="mx-glass absolute bottom-0 left-0 top-0 z-[500] flex w-80 flex-col gap-3 overflow-hidden rounded-2xl p-3">
          {error ? <p role="alert" className="text-sm text-[var(--mx-danger)]">{error}</p> : null}
          {fields && fields.blocks.length === 0 ? <p className="text-sm">Още няма качени ниви.</p> : null}
          <FieldFilters {...filterProps} />
          <div className="min-h-0 flex-1">
            <FieldList data={listed} crop={crop} plan={planName} progress={planSteps} selectedId={selected?.id} onSelect={onMapSelect} onRemove={planId ? (id) => void dropPlanField(id) : undefined} onStop={planId ? () => void stopPlan() : undefined} />
          </div>
        </aside>

        <section className="mx-glass absolute bottom-0 right-0 top-0 z-[500] flex w-[25rem] min-h-0 flex-col overflow-hidden rounded-2xl p-3">
          {selected ? (
            <FieldHistoryPanel fieldId={selected.id} name={selected.name} areaDka={selected.areaDka} season={year} siblings={siblings} onClose={closeSelection} onSaved={refreshAfterSave} onOpenHistory={() => { setHistoryQuery(selectedTitle || selected.name); setHistoryOpen(true); }} />
          ) : (
            <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[var(--mx-line)] bg-[var(--mx-card)] text-[var(--mx-ink)]">
              <h2 className="shrink-0 border-b border-[var(--mx-line)] px-4 py-3 text-sm font-semibold tracking-tight">Записи за стопанството</h2>
              <div className="min-h-0 flex-1 overflow-auto px-2 py-2">
                <ActivityList groups={groups} total={activity.length} onOpen={openRecord} />
              </div>
            </div>
          )}
        </section>
        </div>
      </div>
    </main>
  );
}
