"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { FieldHistoryPanel } from "@/components/field-history-panel";
import { FieldFilters } from "@/components/field-filters";
import { FieldList, FieldSwatch, fieldsTitle } from "@/components/field-list";
import { WarehousePanel } from "@/components/warehouse-panel";
import { OfflineBanner } from "@/components/offline-banner";
import { downloadReport, downloadYearReport } from "@/lib/report";
import { filterFields, nextSeason, uniqueValues } from "@/lib/field-filter";
import { CropBar } from "@/components/crop-bar";
import { PlanBar, fieldProgress, planTitle, type PlanProgress } from "@/components/plan-bar";
import { PlanPanel, planBlockOptions } from "@/components/plan-panel";
import { MobileSheet } from "@/components/mobile-sheet";
import { readCache, saveCache, online } from "@/lib/offline";
import { warmHistories } from "@/lib/field-cache";
import { FarmDiary, type ReportRow } from "@/components/farm-diary";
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

export default function MapPage() {
  const router = useRouter();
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
  const [plans, setPlans] = useState<PlanProgress[]>([]);
  const [planId, setPlanId] = useState("");
  const [diaryFile, setDiaryFile] = useState<"farm" | "year">("farm");
  const headerRef = useRef<HTMLElement>(null);
  const [dynamicTop, setDynamicTop] = useState("");
  const filtered = filterFields(fields?.geojson ?? null, query, crop, year);
  const activePlan = plans.find((plan) => plan.id === planId);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setDynamicTop(`${el.offsetHeight}px`);
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [ready, plans.length, crop]);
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

  const showCrops = filtered.features.length > 0;
  const barRows = (showCrops ? 1 : 0) + (plans.length > 0 ? 1 : 0);
  const mobileTop = dynamicTop || (barRows >= 2 ? "calc(6.5rem + env(safe-area-inset-top))" : barRows === 1 ? "calc(4.75rem + env(safe-area-inset-top))" : "calc(3rem + env(safe-area-inset-top))");
  const barClass = barRows >= 2 ? "mobile-bar-plans" : barRows === 1 ? "mobile-bar-crops" : "mobile-bar";

  return (
    <main className="min-h-screen lg:flex lg:h-dvh lg:flex-col lg:overflow-hidden" style={{ "--mobile-top": mobileTop } as React.CSSProperties}>
      <header ref={headerRef} className={`${barClass} fixed inset-x-0 top-0 z-[600] flex flex-col bg-[#e8b923] text-white lg:hidden`}>
        <div className="flex h-12 w-full items-center px-2">
          <button className="grid h-10 w-10 shrink-0 place-items-center text-xl" type="button" onClick={() => setMenu(true)}>☰</button>
          <input className="mx-1 h-9 min-w-0 flex-1 rounded-full bg-white px-3 text-base text-black placeholder:text-black/40" placeholder="Търси нива" value={query} onChange={(event) => setQuery(event.target.value)} />
          {query ? <button className="px-1 text-sm" type="button" onClick={() => setQuery("")}>✕</button> : null}
          <button className="ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/10 text-sm" type="button" onClick={() => void signOut()} title="Изход">⏻</button>
        </div>
        <OfflineBanner />
        {showCrops || plans.length > 0 ? (
          <div className="bg-[#f4f0e8] text-[#1c1916]">
            {showCrops ? <CropBar scroll data={filterFields(fields?.geojson ?? null, "", "", year)} crop={crop} onCrop={pickCrop} /> : null}
            <PlanBar scroll plans={plans} planId={planId} onPlan={pickPlan} />
          </div>
        ) : null}
      </header>
      <div className="mobile-map fixed inset-x-0 bottom-0 lg:hidden" style={{ "--sheet": selected ? "7.5rem" : "0px" } as React.CSSProperties}>
        {mobile ? <FieldMap tall data={filtered} highlightId={selected?.id} clientId={clientId} onSelect={(field) => { setSelected(field); setSheetOpen(Boolean(field)); }} onChanged={() => void loadFields()} /> : null}
        {error ? <p className="absolute left-3 right-16 top-16 z-[520] rounded bg-white px-3 py-2 text-sm shadow">{error}</p> : null}
        {selected ? (
          <MobileSheet
            open={sheetOpen}
            onOpen={() => setSheetOpen(true)}
            onClose={() => setSheetOpen(false)}
            title={`${String(filtered.features.find((feature) => String(feature.properties?.field_id ?? feature.id ?? "") === selected.id)?.properties?.local_name || selected.name)} · ${selected.areaDka ?? "?"} дка`}
            onClear={() => { setSelected(null); setSheetOpen(false); }}
          >
            <FieldHistoryPanel fieldId={selected.id} name={selected.name} areaDka={selected.areaDka} season={year} siblings={planBlockOptions(fields?.geojson ?? null)} onClose={() => { setSelected(null); setSheetOpen(false); }} onSaved={() => { void loadActivity(); void loadFields(); void loadPlans(); }} />
          </MobileSheet>
        ) : null}
      </div>
      {query.trim() && mobile ? (
        <div className="fixed inset-x-0 z-[640] max-h-64 overflow-auto bg-white shadow lg:hidden" style={{ top: "var(--mobile-top)" }}>
          {matches.length === 0 ? <p className="px-3 py-3 text-sm text-black/50">Няма такава нива.</p> : null}
          <ul>
            {matches.map((feature) => {
              const id = String(feature.properties?.field_id ?? feature.id ?? "");
              const name = String(feature.properties?.local_name || feature.properties?.block_name);
              return (
                <li key={id} className="border-b border-black/5">
                  <button className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left" type="button" onClick={() => { setSelected({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setSheetOpen(true); setQuery(""); }}>
                    <FieldSwatch color={String(feature.properties?.color || "")} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{name}</span>
                      <span className="text-xs text-black/50">{String(feature.properties?.crop || "Неопределено")}</span>
                    </span>
                    <span className="text-sm">{String(feature.properties?.area_dka ?? "")} дка</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {menu ? (
        <div className="fixed inset-0 z-[700] bg-black/40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="h-full w-[min(20rem,100vw)] overflow-auto bg-white" onClick={(event) => event.stopPropagation()}>
            <div className="sticky top-0 z-10 bg-[#e8b923] text-white">
              <div className="flex items-center justify-between px-3 py-3">
                <h2>{fieldsTitle(crop, planName)}</h2>
                <button type="button" onClick={() => setMenu(false)}>✕</button>
              </div>
              <div className="flex">
                <button className={`flex-1 py-2 text-sm ${menuTab === "fields" ? "bg-white text-black" : ""}`} type="button" onClick={() => setMenuTab("fields")}>Ниви</button>
                <button className={`flex-1 py-2 text-sm ${menuTab === "farm" ? "bg-white text-black" : ""}`} type="button" onClick={() => setMenuTab("farm")}>Записи</button>
              </div>
            </div>
            {menuTab === "fields" ? (
            <div className="space-y-3 p-3">
              <FieldFilters hideActions hideSearch query={query} crop={crop} year={year} crops={uniqueValues(fields?.geojson ?? null, "crop")} years={[...new Set([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")])].sort()} onQuery={setQuery} onCrop={pickCrop} onYear={(value) => { setPlanId(""); setYear(value); void loadFields(clientId, value); }} onNewYear={() => void createYear()} onDeleteYear={() => void deleteYear()} onExportYear={() => void exportYear()} />
              <div className="flex flex-wrap gap-2">
                <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={() => void createYear()}>Нова година</button>
                <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={() => void openYear()} disabled={!year}>Годината</button>
                <button className="rounded border border-red-200 px-3 py-2 text-sm text-red-700" type="button" onClick={() => void deleteYear()} disabled={!year}>Изтрий година</button>
              </div>
              <ul className="divide-y divide-black/10">
                {listed.features.map((feature) => {
                  const id = String(feature.properties?.field_id ?? feature.id ?? "");
                  const step = planSteps[id];
                  return (
                    <li key={id} className="relative">
                      <button className="flex w-full items-center justify-between gap-2 py-3 pr-6 text-left" type="button" onClick={() => { setSelected({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setSheetOpen(true); setMenu(false); }}>
                        <FieldSwatch color={String(feature.properties?.color || "")} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{String(feature.properties?.local_name || feature.properties?.block_name)}</span>
                          <span className="text-xs text-black/50">{String(feature.properties?.block_name)}</span>
                          {step ? <span className="block text-xs"><span className="text-green-700">{step.done} дка · {step.donePct}%</span>{" · "}<span className="text-red-700">остават {step.remain} дка · {step.remainPct}%</span></span> : null}
                        </span>
                        <span className="text-sm">{String(feature.properties?.area_dka ?? "")} дка</span>
                      </button>
                      {planId ? <button className="absolute right-0 top-1 grid h-5 w-5 place-items-center text-sm text-black/40" type="button" title="Махни от плана" onClick={() => void dropPlanField(id)}>✕</button> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
            ) : (
            <div className="space-y-4 p-3">
              <button className="w-full rounded border border-black/10 px-3 py-3 text-sm" type="button" onClick={() => { setPlansOpen(true); setMenu(false); }}>Планове</button>
              <button className="w-full rounded border border-black/10 px-3 py-3 text-sm" type="button" onClick={() => { setWarehouse(true); setMenu(false); }}>Склад</button>
              <button className="w-full rounded bg-[#234237] px-3 py-3 text-sm text-white" type="button" onClick={() => void openDiary()}>Дневник на стопанството</button>
              <section>
                <h2 className="text-sm">История на стопанството</h2>
                {activity.length === 0 ? <p className="mt-2 text-sm text-black/50">Още няма.</p> : null}
                {Object.entries(groups).map(([day, items]) => (
                  <section key={day} className="mt-3">
                    <h3 className="text-xs uppercase tracking-wide text-black/50">{day}</h3>
                    <ul className="mt-1 divide-y divide-black/5">
                      {items.map((item) => (
                        <li key={item.id}>
                          <button className="w-full py-2 text-left text-sm hover:bg-black/5 disabled:hover:bg-transparent" type="button" disabled={!item.block} onClick={() => openRecord(item)}>
                            <div className="flex items-baseline justify-between gap-3">
                              <div className="font-medium">{item.who}</div>
                              <div className="text-xs text-black/50">{new Date(item.created_at).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}</div>
                            </div>
                            <div className="text-black/70">{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </section>
              <p className="text-xs text-black/50">За икона на началния екран: на iPhone Сподели → Добави към началния екран. На Android менюто на браузъра → Добави към началния екран.</p>
            </div>
            )}
          </div>
        </div>
      ) : null}
      {warehouse && clientId ? <WarehousePanel clientId={clientId} onClose={() => setWarehouse(false)} /> : null}
      {plansOpen && clientId ? <PlanPanel clientId={clientId} season={year} blocks={planBlockOptions(fields?.geojson ?? null)} plans={plans} onClose={() => setPlansOpen(false)} onSaved={() => void loadPlans()} /> : null}
      {diary ? <FarmDiary rows={diary} onClose={() => setDiary(null)} onDownload={() => diaryFile === "year" ? downloadYearReport(`godina-${year}.csv`, diary as Record<string, string | number | null>[]) : downloadReport("otchet.csv", diary as Record<string, string | number | null>[])} /> : null}
      <header className="hidden items-center justify-between border-b border-black/10 px-4 py-4 sm:px-6 lg:flex">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Агро Смарт Консултинг</p>
          <h1 className="mt-1 text-2xl">Моите ниви</h1>
        </div>
        <div className="flex gap-3">
          <button className="text-sm underline" onClick={() => setPlansOpen(true)}>Планове</button>
          <button className="text-sm underline" onClick={() => setWarehouse(true)}>Склад</button>
          <button className="text-sm underline" onClick={() => void openDiary()}>Отчет</button>
          <button className="text-sm underline" onClick={() => void signOut()}>Изход</button>
        </div>
      </header>
      <div className="hidden lg:block">
        <CropBar data={filterFields(fields?.geojson ?? null, "", "", year)} crop={crop} onCrop={pickCrop} />
        <PlanBar plans={plans} planId={planId} onPlan={pickPlan} />
      </div>
      <section className="hidden min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4 lg:flex">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {fields && fields.blocks.length === 0 ? <p className="text-sm">Още няма качени ниви.</p> : null}
        <FieldFilters
          query={query}
          crop={crop}
          year={year}
          crops={uniqueValues(fields?.geojson ?? null, "crop")}
          years={[...new Set([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")])].sort()}
          onQuery={setQuery}
          onCrop={pickCrop}
          onYear={(value) => { setPlanId(""); setYear(value); void loadFields(clientId, value); }}
          onNewYear={() => void createYear()}
          onDeleteYear={() => void deleteYear()}
          onExportYear={() => void openYear()}
        />
        <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[18rem_minmax(0,1fr)_22rem]">
          <div className="min-h-0 max-h-80 overflow-hidden xl:max-h-none">
            <FieldList data={listed} crop={crop} plan={planName} progress={planSteps} selectedId={selected?.id} onSelect={setSelected} onRemove={planId ? (id) => void dropPlanField(id) : undefined} />
          </div>
          <div className="min-h-[28rem] xl:min-h-0">
            {!mobile ? <FieldMap data={filtered} highlightId={selected?.id} clientId={clientId} onSelect={setSelected} onChanged={() => void loadFields()} /> : <div className="h-full" />}
          </div>
          <div className="min-h-0 overflow-hidden">
            {selected ? (
              <FieldHistoryPanel fieldId={selected.id} name={selected.name} areaDka={selected.areaDka} season={year} siblings={planBlockOptions(fields?.geojson ?? null)} onClose={() => setSelected(null)} onSaved={() => { void loadActivity(); void loadFields(); void loadPlans(); }} />
            ) : (
              <div className="h-full overflow-auto rounded-lg border border-black/10 bg-white/70 p-3">
                <h2 className="text-sm">Записи за стопанството</h2>
                {activity.length === 0 ? <p className="mt-2 text-sm text-black/50">Още няма.</p> : null}
                {Object.entries(groups).map(([day, items]) => (
                  <section key={day} className="mt-3">
                    <h3 className="text-xs uppercase tracking-wide text-black/50">{day}</h3>
                    <ul className="mt-1 divide-y divide-black/5">
                      {items.map((item) => (
                        <li key={item.id}>
                          <button className="w-full py-2 text-left text-sm hover:bg-black/5 disabled:hover:bg-transparent" type="button" disabled={!item.block} onClick={() => openRecord(item)}>
                            <div className="flex items-baseline justify-between gap-3">
                              <div className="font-medium">{item.who}</div>
                              <div className="text-xs text-black/50">{new Date(item.created_at).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}</div>
                            </div>
                            <div className="text-black/70">{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
