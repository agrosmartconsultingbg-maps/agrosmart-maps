"use client";

import { FormEvent, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { FieldHistoryPanel } from "@/components/field-history-panel";
import { FieldFilters } from "@/components/field-filters";
import { FieldList, FieldSwatch, fieldsTitle } from "@/components/field-list";
import { WarehousePanel } from "@/components/warehouse-panel";
import { OfflineBanner } from "@/components/offline-banner";
import { ZipUpload } from "@/components/zip-upload";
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
type ClientRow = { id: string; name: string; village: string | null };
type AccountRow = { client_id: string; user_id: string; email: string | null; label: string | null };
type ActivityRow = {
  id: string;
  created_at: string;
  action: string;
  summary: string;
  who: string;
  email: string | null;
  farm: string | null;
  client_id: string | null;
  block: string | null;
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

export default function AdminPage() {
  const router = useRouter();
  const headerRef = useRef<HTMLElement>(null);
  const [dynamicTop, setDynamicTop] = useState("");
  const [ready, setReady] = useState(false);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [fields, setFields] = useState<FieldCollection | null>(null);
  const [clientName, setClientName] = useState("");
  const [village, setVillage] = useState("");
  const [label, setLabel] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [query, setQuery] = useState("");
  const [crop, setCrop] = useState("");
  const [year, setYear] = useState("");
  const [extraYears, setExtraYears] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [selectedBlock, setSelectedBlock] = useState<SelectedField | null>(null);
  const [pendingBlock, setPendingBlock] = useState<string | null>(null);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [menu, setMenu] = useState(false);
  const [menuTab, setMenuTab] = useState<"fields" | "farm">("fields");
  const [mobile, setMobile] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [diary, setDiary] = useState<ReportRow[] | null>(null);
  const [warehouse, setWarehouse] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [plans, setPlans] = useState<PlanProgress[]>([]);
  const [planId, setPlanId] = useState("");
  const [diaryFile, setDiaryFile] = useState<"farm" | "year">("farm");

  const selected = clients.find((client) => client.id === selectedId);
  const people = accounts.filter((account) => account.client_id === selectedId);
  const farmActivity = activity.filter((item) => !selectedId || item.client_id === selectedId);
  const filtered = filterFields(fields?.geojson ?? null, query, crop, year);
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
  const groups = farmActivity.reduce<Record<string, ActivityRow[]>>((acc, item) => {
    const key = dayLabel(item.created_at);
    acc[key] = acc[key] ?? [];
    acc[key].push(item);
    return acc;
  }, {});


  function fieldFromBlock(name: string | null, collection = fields) {
    if (!name || !collection) return null;
    const feature = collection.geojson.features.find((item) => {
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
    if (item.client_id && item.client_id !== selectedId) {
      setSelectedId(item.client_id);
      setShowAll(false);
      setPendingBlock(item.block);
      setMenu(false);
      return;
    }
    const field = fieldFromBlock(item.block);
    if (!field) return;
    setSelectedBlock(field);
    setMenu(false);
    setSheetOpen(true);
  }

  async function load() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const [clientsRes, accountsRes, activityRes] = await Promise.all([
      supabase.rpc("my_clients"),
      supabase.rpc("client_accounts"),
      supabase.rpc("recent_activity"),
    ]);
    if (clientsRes.error) setError(clientsRes.error.message);
    const rows = (clientsRes.data ?? []) as ClientRow[];
    setClients(rows);
    setSelectedId((current) => current || rows[0]?.id || "");
    setAccounts((accountsRes.data ?? []) as AccountRow[]);
    if (activityRes.error || !activityRes.data) {
      const cached = readCache<ActivityRow[]>("activity");
      if (cached) setActivity(cached);
    } else {
      saveCache("activity", activityRes.data);
      setActivity(activityRes.data as ActivityRow[]);
    }
  }

  async function createYear() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selectedId) return;
    const name = prompt("Година за планове", nextSeason([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")]));
    if (!name) return;
    const { error: saveError } = await supabase.rpc("add_season", { p_client_id: selectedId, p_season: name });
    if (saveError) { setError(saveError.message); return; }
    setExtraYears((current) => [...new Set([...current, name])]);
    setYear(name);
    await loadFields(selectedId, name);
  }

  async function loadFields(id: string, season = year) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !id) return;
    const { data: seasons } = await supabase.rpc("list_seasons", { p_client_id: id });
    const list = ((seasons ?? []) as { season: string }[]).map((item) => item.season).sort();
    setExtraYears(list);
    if (!season && list.at(-1)) season = list.at(-1)!;
    if (season && season !== year) setYear(season);
    const { data, error: loadError } = await supabase.rpc("my_fields_geojson", { p_client_id: id, p_season: season || null });
    let collection = data as GeoJSON.FeatureCollection | null;
    if (loadError || !collection) {
      const cached = readCache<GeoJSON.FeatureCollection>(`fields:${id}`);
      if (!cached) { setError("Няма запазени ниви. Отвори веднъж с интернет, докато си в стопанството."); return; }
      collection = cached;
      setError("Офлайн. Показвам запазените ниви.");
    } else {
      saveCache(`fields:${id}`, collection);
      const ids = collection.features.map((feature) => String(feature.properties?.field_id ?? "")).filter(Boolean);
      void warmHistories(ids, season);
      void supabase.rpc("farm_report", { p_client_id: id }).then(({ data: report }) => {
        if (report) saveCache(`report:${id}`, report);
      });
      if (season) {
        void supabase.rpc("year_report", { p_client_id: id, p_season: season }).then(({ data: report }) => {
          if (report) saveCache(`year:${id}:${season}`, report);
        });
      }
      setError("");
    }
    setFields({
      geojson: collection,
      blocks: collection.features.map((feature) => ({
        name: String(feature.properties?.block_name ?? "Блок"),
        areaDka: Number(feature.properties?.area_dka ?? 0),
      })),
    });
    setSelectedBlock((current) => {
      if (!current) return current;
      const feature = collection.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === current.id);
      return feature ? { ...current, areaDka: Number(feature.properties?.area_dka ?? current.areaDka) } : current;
    });
  }

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  async function loadPlans(farmId = selectedId, season = year) {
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
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/"); return; }
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) { router.replace("/"); return; }
      const { data: role } = await supabase.rpc("my_role");
      if (role !== "admin") { router.replace("/map"); return; }
      setReady(true);
      void load();
    });
  }, [router]);

  useEffect(() => {
    if (ready && selectedId) void loadFields(selectedId, "");
  }, [ready, selectedId]);

  useEffect(() => {
    if (ready && selectedId) void loadPlans(selectedId, year);
  }, [ready, selectedId, year]);

  useEffect(() => {
    if (!pendingBlock || !fields) return;
    const field = fieldFromBlock(pendingBlock);
    if (field) setSelectedBlock(field);
    setPendingBlock(null);
  }, [fields, pendingBlock]);

  async function createClient(event: FormEvent) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true); setError(""); setDone("");
    const { data, error: createError } = await supabase.rpc("create_client", { p_name: clientName, p_village: village });
    setBusy(false);
    if (createError) { setError(createError.message); return; }
    setDone(`Стопанство ${clientName} е създадено.`);
    setClientName(""); setVillage(""); setSelectedId(String(data));
    await load();
  }

  async function renameFarm() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selected) return;
    const name = prompt("Ново име", selected.name);
    if (!name) return;
    const nextVillage = prompt("Село", selected.village ?? "") ?? "";
    const { error: saveError } = await supabase.rpc("update_client", { p_id: selected.id, p_name: name, p_village: nextVillage });
    if (saveError) { setError(saveError.message); return; }
    setDone("Стопанството е преименувано.");
    await load();
  }

  async function removeFarm() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selected) return;
    if (!confirm(`Да изтрия ${selected.name}? Нивите и записите ще се изтрият.`)) return;
    const { error: saveError } = await supabase.rpc("delete_client", { p_id: selected.id });
    if (saveError) { setError(saveError.message); return; }
    setSelectedId("");
    setFields(null);
    setDone("Стопанството е изтрито.");
    await load();
  }

  async function deleteYear() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selectedId || !year) return;
    if (!confirm(`Да изтрия година ${year}? Махат се плановете, обработките и визитите за нея.`)) return;
    const removed = year;
    const { error: saveError } = await supabase.rpc("delete_season", { p_client_id: selectedId, p_season: removed });
    if (saveError) { setError(saveError.message); return; }
    const { data: seasons } = await supabase.rpc("list_seasons", { p_client_id: selectedId });
    const next = ((seasons ?? []) as { season: string }[]).map((item) => item.season).sort().at(-1) ?? "";
    setYear(next);
    await loadFields(selectedId, next);
    setDone(`Година ${removed} е изтрита.`);
  }

  async function exportYear() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selected || !year) return;
    const { data, error: reportError } = await supabase.rpc("year_report", { p_client_id: selected.id, p_season: year });
    if (reportError) { setError(reportError.message); return; }
    downloadYearReport(`${selected.name}-${year}.csv`, (data ?? []) as Record<string, string | number | null>[]);
  }

  async function openDiary() {
    const supabase = getSupabaseBrowserClient();
    if (!selected) return;
    const cached = readCache<ReportRow[]>(`report:${selected.id}`);
    if (!supabase || !online()) {
      setDiaryFile("farm");
      setDiary(cached ?? []);
      setMenu(false);
      return;
    }
    const { data, error: reportError } = await supabase.rpc("farm_report", { p_client_id: selected.id });
    if (reportError || !data) {
      if (cached) { setDiaryFile("farm"); setDiary(cached); setMenu(false); return; }
      setError(reportError?.message ?? "Няма отчет");
      return;
    }
    saveCache(`report:${selected.id}`, data);
    setDiaryFile("farm");
    setDiary(data as ReportRow[]);
    setMenu(false);
  }

  async function openYear() {
    const supabase = getSupabaseBrowserClient();
    if (!selected || !year) return;
    const key = `year:${selected.id}:${year}`;
    const cached = readCache<ReportRow[]>(key);
    if (!supabase || !online()) {
      setDiaryFile("year");
      setDiary(cached ?? []);
      setMenu(false);
      return;
    }
    const { data, error: reportError } = await supabase.rpc("year_report", { p_client_id: selected.id, p_season: year });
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

  async function addAccount(event: FormEvent) {
    event.preventDefault();
    const admin = getSupabaseBrowserClient();
    if (!admin || !selectedId) return;
    setBusy(true); setError(""); setDone("");
    const { data: created, error: createError } = await admin.functions.invoke("create-account", { body: { client_id: selectedId, email, password, label } });
    setBusy(false);
    if (createError) {
      let message = createError.message;
      const context = (createError as { context?: { json?: () => Promise<{ error?: string }> } }).context;
      if (context?.json) {
        const body = await context.json().catch(() => null);
        if (body?.error) message = body.error;
      }
      setError((created as { error?: string } | null)?.error || message);
      return;
    }
    setDone(`Профил за ${selected?.name ?? "стопанството"}: ${email}`);
    setLabel(""); setEmail(""); setPassword("");
    await load();
  }

  async function changePassword(userId: string, nextPassword: string) {
    const admin = getSupabaseBrowserClient();
    if (!admin || nextPassword.length < 6) return;
    setBusy(true); setError(""); setDone("");
    const { error: changeError } = await admin.functions.invoke("set-password", { body: { user_id: userId, password: nextPassword } });
    setBusy(false);
    if (changeError) { setError(changeError.message); return; }
    setDone("Паролата е сменена. Кажи я по телефона.");
  }

  async function deleteAccount(userId: string, who: string) {
    if (!confirm(`Да изтрия профила на ${who}?`)) return;
    const admin = getSupabaseBrowserClient();
    if (!admin) return;
    setBusy(true); setError(""); setDone("");
    const { data: removed, error: deleteError } = await admin.functions.invoke("delete-account", { body: { user_id: userId } });
    setBusy(false);
    if (deleteError) {
      let message = deleteError.message;
      const context = (deleteError as { context?: { json?: () => Promise<{ error?: string }> } }).context;
      if (context?.json) {
        const body = await context.json().catch(() => null);
        if (body?.error) message = body.error;
      }
      setError((removed as { error?: string } | null)?.error || message);
      return;
    }
    setDone(`Профилът на ${who} е изтрит.`);
    await load();
  }

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setDynamicTop(`${el.offsetHeight}px`);
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [ready, plans.length, crop]);

  if (!ready) return <main className="p-6 text-sm">Проверявам достъпа...</main>;

  const showCrops = filtered.features.length > 0;
  const barRows = (showCrops ? 1 : 0) + (plans.length > 0 ? 1 : 0);
  const mobileTop = dynamicTop || (barRows >= 2 ? "calc(6.5rem + env(safe-area-inset-top))" : barRows === 1 ? "calc(4.75rem + env(safe-area-inset-top))" : "calc(3rem + env(safe-area-inset-top))");
  const barClass = barRows >= 2 ? "mobile-bar-plans" : barRows === 1 ? "mobile-bar-crops" : "mobile-bar";

  return (
    <main className="min-h-screen" style={{ "--mobile-top": mobileTop } as React.CSSProperties}>
      <header ref={headerRef} className={`${barClass} fixed inset-x-0 top-0 z-[600] flex flex-col bg-[#e8b923] text-white lg:hidden`}>
        <div className="flex h-12 w-full items-center px-2">
          <button className="grid h-10 w-10 shrink-0 place-items-center text-xl" type="button" onClick={() => setMenu(true)}>☰</button>
          <input className="mx-1 h-9 min-w-0 flex-1 rounded-full bg-white px-3 text-base text-black placeholder:text-black/40" placeholder="Търси нива" value={query} onChange={(event) => setQuery(event.target.value)} />
          {query ? <button className="px-1 text-sm" type="button" onClick={() => setQuery("")}>✕</button> : null}
          <button className="ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/10 text-sm" type="button" onClick={() => void getSupabaseBrowserClient()?.auth.signOut().then(() => router.replace("/"))} title="Изход">⏻</button>
        </div>
        <OfflineBanner />
        {showCrops || plans.length > 0 ? (
          <div className="bg-[#f4f0e8] text-[#1c1916]">
            {showCrops ? <CropBar scroll data={filterFields(fields?.geojson ?? null, "", "", year)} crop={crop} onCrop={pickCrop} /> : null}
            <PlanBar scroll plans={plans} planId={planId} onPlan={pickPlan} />
          </div>
        ) : null}
      </header>
      <div className="mobile-map fixed inset-x-0 bottom-0 lg:hidden" style={{ "--sheet": selectedBlock ? "7.5rem" : "0px" } as React.CSSProperties}>
        {mobile ? <FieldMap tall data={filtered} highlightId={selectedBlock?.id} clientId={selectedId} onSelect={(field) => { setSelectedBlock(field); setSheetOpen(Boolean(field)); }} onChanged={() => void loadFields(selectedId)} /> : null}
        {error ? <p className="absolute left-3 right-16 top-16 z-[520] rounded bg-white px-3 py-2 text-sm shadow">{error}</p> : null}
        {selectedBlock ? (
          <MobileSheet
            open={sheetOpen}
            onOpen={() => setSheetOpen(true)}
            onClose={() => setSheetOpen(false)}
            title={`${String(filtered.features.find((feature) => String(feature.properties?.field_id ?? feature.id ?? "") === selectedBlock.id)?.properties?.local_name || selectedBlock.name)} · ${selectedBlock.areaDka ?? "?"} дка`}
            onClear={() => { setSelectedBlock(null); setSheetOpen(false); }}
          >
            <FieldHistoryPanel fieldId={selectedBlock.id} name={selectedBlock.name} areaDka={selectedBlock.areaDka} season={year} siblings={planBlockOptions(fields?.geojson ?? null)} onClose={() => { setSelectedBlock(null); setSheetOpen(false); }} onSaved={() => { void load(); void loadFields(selectedId); void loadPlans(selectedId, year); }} />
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
                  <button className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left" type="button" onClick={() => { setSelectedBlock({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setSheetOpen(true); setQuery(""); }}>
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
                <h2>{selected?.name ?? "Стопанство"}</h2>
                <button type="button" onClick={() => setMenu(false)}>✕</button>
              </div>
              <div className="flex">
                <button className={`flex-1 py-2 text-sm ${menuTab === "fields" ? "bg-white text-black" : ""}`} type="button" onClick={() => setMenuTab("fields")}>Ниви</button>
                <button className={`flex-1 py-2 text-sm ${menuTab === "farm" ? "bg-white text-black" : ""}`} type="button" onClick={() => setMenuTab("farm")}>Стопанство</button>
              </div>
            </div>
            {menuTab === "fields" ? (
            <div className="space-y-3 p-3">
              <select className="w-full rounded border border-black/10 px-3 py-2 text-base" value={selectedId} onChange={(e) => { setPlanId(""); setSelectedId(e.target.value); setShowAll(false); setSelectedBlock(null); }}>
                {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
              <FieldFilters hideActions hideSearch query={query} crop={crop} year={year} crops={uniqueValues(fields?.geojson ?? null, "crop")} years={[...new Set([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")])].sort()} onQuery={setQuery} onCrop={pickCrop} onYear={(value) => { setPlanId(""); setYear(value); void loadFields(selectedId, value); }} onNewYear={() => void createYear()} onDeleteYear={() => void deleteYear()} onExportYear={() => void exportYear()} />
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
                      <button className="flex w-full items-center justify-between gap-2 py-3 pr-6 text-left" type="button" onClick={() => { setSelectedBlock({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setSheetOpen(true); setMenu(false); }}>
                        <FieldSwatch color={String(feature.properties?.color || "")} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{String(feature.properties?.local_name || feature.properties?.block_name)}</span>
                          {step ? <span className="block text-xs"><span className="text-green-700">{step.done} дка · {step.donePct}%</span>{" · "}<span className="text-red-700">остават {step.remain} дка · {step.remainPct}%</span></span> : null}
                          <span className="text-xs text-black/50">{String(feature.properties?.block_name)}</span>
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
                <div className="flex items-center justify-between">
                  <h2 className="text-sm">История</h2>
                  <button className="text-xs underline" type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? "Само това" : "Всички"}</button>
                </div>
                {farmActivity.length === 0 && !showAll ? <p className="mt-2 text-sm text-black/50">Още няма.</p> : null}
                {Object.entries(showAll ? activity.reduce<Record<string, ActivityRow[]>>((acc, item) => { const key = dayLabel(item.created_at); acc[key] = acc[key] ?? []; acc[key].push(item); return acc; }, {}) : groups).map(([day, items]) => (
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
                            <div className="text-black/70">{showAll && item.farm ? `${item.farm} · ` : ""}{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </section>
              {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
              {error ? <p className="text-sm text-red-700">{error}</p> : null}
              <p className="text-xs text-black/50">Ново стопанство, ZIP, профили и пароли са само на компютър.</p>
              <p className="text-xs text-black/50">За икона на началния екран: на iPhone Сподели → Добави към началния екран. На Android менюто на браузъра → Добави към началния екран.</p>
            </div>
            )}
          </div>
        </div>
      ) : null}
      {warehouse && selectedId ? <WarehousePanel clientId={selectedId} onClose={() => setWarehouse(false)} /> : null}
      {plansOpen && selectedId ? <PlanPanel clientId={selectedId} season={year} blocks={planBlockOptions(fields?.geojson ?? null)} plans={plans} onClose={() => setPlansOpen(false)} onSaved={() => void loadPlans(selectedId, year)} /> : null}
      {diary ? <FarmDiary rows={diary} onClose={() => setDiary(null)} onDownload={() => diaryFile === "year" ? downloadYearReport(`${selected?.name ?? "godina"}-${year}.csv`, diary as Record<string, string | number | null>[]) : downloadReport(`${selected?.name ?? "otchet"}.csv`, diary as Record<string, string | number | null>[])} /> : null}
      <header className="hidden items-center justify-between border-b border-black/10 px-4 py-4 sm:px-6 lg:flex">
        <div><p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Админ</p><h1 className="mt-1 text-2xl">Стопанства</h1></div>
        <div className="flex items-center gap-3">
          <select className="rounded border border-black/10 bg-white px-3 py-2 text-sm" value={selectedId} onChange={(e) => { setPlanId(""); setSelectedId(e.target.value); setShowAll(false); setSelectedBlock(null); }}>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
          <button className="text-sm underline" onClick={() => void getSupabaseBrowserClient()?.auth.signOut().then(() => router.replace("/"))}>Изход</button>
        </div>
      </header>
      <div className="hidden lg:block">
        <CropBar data={filterFields(fields?.geojson ?? null, "", "", year)} crop={crop} onCrop={pickCrop} />
        <PlanBar plans={plans} planId={planId} onPlan={pickPlan} />
      </div>
      <section className="hidden space-y-4 p-4 sm:p-6 lg:block">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <div className="space-y-4">
          <div className="relative">
            <FieldFilters
              query={query}
              crop={crop}
              year={year}
              crops={uniqueValues(fields?.geojson ?? null, "crop")}
              years={[...new Set([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")])].sort()}
              onQuery={setQuery}
              onCrop={pickCrop}
              onYear={(value) => { setPlanId(""); setYear(value); void loadFields(selectedId, value); }}
              onNewYear={() => void createYear()}
              onDeleteYear={() => void deleteYear()}
              onExportYear={() => void openYear()}
            />
          </div>
          <div className="grid h-[calc(100dvh-11rem)] min-h-[32rem] gap-4 xl:grid-cols-[18rem_minmax(0,1fr)_22rem]">
            <div className="min-h-0 max-h-80 overflow-hidden xl:max-h-none">
              <FieldList data={listed} crop={crop} plan={planName} progress={planSteps} selectedId={selectedBlock?.id} onSelect={setSelectedBlock} onRemove={planId ? (id) => void dropPlanField(id) : undefined} />
            </div>
            <div className="min-h-0">
              {!mobile ? <FieldMap data={filtered} highlightId={selectedBlock?.id} clientId={selectedId} onSelect={setSelectedBlock} onChanged={() => void loadFields(selectedId)} /> : <div className="h-full" />}
            </div>
            <div className="min-h-0 overflow-hidden">
              {selectedBlock ? (
                <FieldHistoryPanel fieldId={selectedBlock.id} name={selectedBlock.name} areaDka={selectedBlock.areaDka} season={year} siblings={planBlockOptions(fields?.geojson ?? null)} onClose={() => setSelectedBlock(null)} onSaved={() => { void load(); void loadFields(selectedId); void loadPlans(selectedId, year); }} />
              ) : (
                <div className="h-full overflow-auto rounded-lg border border-black/10 bg-white/70 p-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm">Записи за {selected?.name ?? "стопанството"}</h2>
                    <button className="text-xs underline" type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? "Само това" : "Всички"}</button>
                  </div>
                  {farmActivity.length === 0 && !showAll ? <p className="mt-2 text-sm text-black/50">Още няма.</p> : null}
                  {Object.entries(showAll ? activity.reduce<Record<string, ActivityRow[]>>((acc, item) => { const key = dayLabel(item.created_at); acc[key] = acc[key] ?? []; acc[key].push(item); return acc; }, {}) : groups).map(([day, items]) => (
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
                              <div className="text-black/70">{showAll && item.farm ? `${item.farm} · ` : ""}{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</div>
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
        <div className="hidden gap-4 border-t border-black/10 pt-4 lg:grid lg:grid-cols-3">
<form className="space-y-2 rounded-lg border border-black/10 bg-white/70 p-3" onSubmit={createClient}>
            <h2 className="text-sm">Ново стопанство</h2>
            <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" placeholder="Име" value={clientName} onChange={(e) => setClientName(e.target.value)} required />
            <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" placeholder="Село" value={village} onChange={(e) => setVillage(e.target.value)} />
            <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy}>Създай</button>
          </form>
          <div className="flex flex-wrap gap-3 text-sm">
            <button className="underline" type="button" onClick={() => void renameFarm()}>Преименувай</button>
            <button className="underline" type="button" onClick={() => setPlansOpen(true)}>Планове</button>
            <button className="underline" type="button" onClick={() => setWarehouse(true)}>Склад</button>
            <button className="underline" type="button" onClick={() => void openDiary()}>Отчет</button>
            <button className="text-red-700 underline" type="button" onClick={() => void removeFarm()}>Изтрий</button>
          </div>
          <ZipUpload onLoaded={async (result) => {
            if (!confirm("Новият файл обновява нивите със същото име. Ниви, които ги няма в файла, се трият заедно с историята. Продължи?")) return;
            setFields(result);
            const supabase = getSupabaseBrowserClient();
            if (!supabase || !selectedId) return;
            const { error: saveError, data } = await supabase.rpc("import_fields", { p_client_id: selectedId, p_features: result.geojson.features, p_replace: true });
            if (saveError) { setError(saveError.message); return; }
            setError("");
            setDone(`Обновени ${data} ниви за ${selected?.name ?? "стопанството"}.`);
            await loadFields(selectedId);
          }} />
          <form className="space-y-2 rounded-lg border border-black/10 bg-white/70 p-3" onSubmit={addAccount}>
            <h2 className="text-sm">Профил за {selected?.name ?? "стопанството"}</h2>
            <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" placeholder="Кой е" value={label} onChange={(e) => setLabel(e.target.value)} />
            <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" type="email" placeholder="Имейл" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" type="text" placeholder="Парола" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
            <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy || !selectedId}>Дай достъп</button>
          </form>
          {people.length > 0 ? (
            <div className="space-y-3 rounded-lg border border-black/10 bg-white/70 p-3">
              <h2 className="text-sm">Профили</h2>
              {people.map((person) => {
                const who = person.label || person.email || "профил";
                return (
                  <div key={person.user_id} className="space-y-2 border-t border-black/5 pt-2 first:border-0 first:pt-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 text-sm">
                        <div className="font-medium">{person.label || "Без име"}</div>
                        <div className="truncate text-xs text-black/60">{person.email}</div>
                      </div>
                      <button className="text-xs text-red-700 underline" type="button" disabled={busy} onClick={() => void deleteAccount(person.user_id, who)}>Изтрий</button>
                    </div>
                    <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); const input = new FormData(event.currentTarget).get("password"); void changePassword(person.user_id, String(input ?? "")); event.currentTarget.reset(); }}>
                      <input className="min-w-0 flex-1 rounded border border-black/10 px-2 py-1 text-sm" name="password" placeholder="Нова парола" required minLength={6} />
                      <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white" disabled={busy}>Смени</button>
                    </form>
                  </div>
                );
              })}
            </div>
          ) : null}
          {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
        </div>
        </div>
      </section>
    </main>
  );
}
