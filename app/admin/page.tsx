"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { FieldHistoryPanel } from "@/components/field-history-panel";
import { FieldFilters } from "@/components/field-filters";
import { OfflineBanner } from "@/components/offline-banner";
import { ZipUpload } from "@/components/zip-upload";
import { downloadReport, downloadYearReport } from "@/lib/report";
import { filterFields, nextSeason, uniqueValues } from "@/lib/field-filter";
import { CropBar } from "@/components/crop-bar";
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
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [menu, setMenu] = useState(false);
  const [menuTab, setMenuTab] = useState<"fields" | "farm">("fields");
  const [mobile, setMobile] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [diary, setDiary] = useState<ReportRow[] | null>(null);

  const selected = clients.find((client) => client.id === selectedId);
  const people = accounts.filter((account) => account.client_id === selectedId);
  const farmActivity = activity.filter((item) => !selectedId || item.client_id === selectedId);
  const filtered = filterFields(fields?.geojson ?? null, query, crop, year);
  const matches = filtered.features.slice(0, 30);
  const groups = farmActivity.reduce<Record<string, ActivityRow[]>>((acc, item) => {
    const key = dayLabel(item.created_at);
    acc[key] = acc[key] ?? [];
    acc[key].push(item);
    return acc;
  }, {});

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
      if (!cached) { setError(loadError?.message ?? "Няма връзка"); return; }
      collection = cached;
      setError("Офлайн. Показвам запазените ниви.");
    } else {
      saveCache(`fields:${id}`, collection);
      const ids = collection.features.map((feature) => String(feature.properties?.field_id ?? "")).filter(Boolean);
      void warmHistories(ids, season);
      void supabase.rpc("farm_report", { p_client_id: id }).then(({ data: report }) => {
        if (report) saveCache(`report:${id}`, report);
      });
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
      setDiary(cached ?? []);
      setMenu(false);
      return;
    }
    const { data, error: reportError } = await supabase.rpc("farm_report", { p_client_id: selected.id });
    if (reportError || !data) {
      if (cached) { setDiary(cached); setMenu(false); return; }
      setError(reportError?.message ?? "Няма отчет");
      return;
    }
    saveCache(`report:${selected.id}`, data);
    setDiary(data as ReportRow[]);
    setMenu(false);
  }

  async function exportReport() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selected) return;
    const { data, error: reportError } = await supabase.rpc("farm_report", { p_client_id: selected.id });
    if (reportError) { setError(reportError.message); return; }
    downloadReport(`${selected.name}.csv`, (data ?? []) as Record<string, string | number | null>[]);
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

  if (!ready) return <main className="p-6 text-sm">Проверявам достъпа...</main>;

  const showCrops = filtered.features.length > 0;

  return (
    <main className="min-h-screen" style={{ "--mobile-top": showCrops ? "calc(4.75rem + env(safe-area-inset-top))" : "calc(3rem + env(safe-area-inset-top))" } as React.CSSProperties}>
      <OfflineBanner />
      <header className={`${showCrops ? "mobile-bar-crops" : "mobile-bar"} fixed inset-x-0 top-0 z-[600] flex flex-col bg-[#e8b923] text-white lg:hidden`}>
        <div className="flex h-12 w-full items-center px-2">
          <button className="grid h-10 w-10 shrink-0 place-items-center text-xl" type="button" onClick={() => setMenu(true)}>☰</button>
          <input className="mx-1 h-9 min-w-0 flex-1 rounded-full bg-white px-3 text-base text-black placeholder:text-black/40" placeholder="Търси нива" value={query} onChange={(event) => setQuery(event.target.value)} />
          {query ? <button className="px-1 text-sm" type="button" onClick={() => setQuery("")}>✕</button> : null}
          <button className="px-2 text-sm" type="button" onClick={() => void getSupabaseBrowserClient()?.auth.signOut().then(() => router.replace("/"))}>Изход</button>
        </div>
        {showCrops ? <div className="bg-[#f4f0e8] text-[#1c1916]"><CropBar scroll data={filtered} /></div> : null}
      </header>
      <div className="mobile-map fixed inset-x-0 bottom-0 lg:hidden" style={{ "--sheet": selectedBlock ? "7.5rem" : "0px" } as React.CSSProperties}>
        {mobile ? <FieldMap tall data={filtered} highlightId={selectedBlock?.id} clientId={selectedId} onSelect={(field) => { setSelectedBlock(field); setSheetOpen(false); }} onChanged={() => void loadFields(selectedId)} /> : null}
        {selectedBlock ? (
          <MobileSheet
            open={sheetOpen}
            onOpen={() => setSheetOpen(true)}
            onClose={() => setSheetOpen(false)}
            title={`${String(filtered.features.find((feature) => String(feature.properties?.field_id ?? feature.id ?? "") === selectedBlock.id)?.properties?.local_name || selectedBlock.name)} · ${selectedBlock.areaDka ?? "?"} дка`}
            onClear={() => { setSelectedBlock(null); setSheetOpen(false); }}
          >
            <FieldHistoryPanel fieldId={selectedBlock.id} name={selectedBlock.name} areaDka={selectedBlock.areaDka} season={year} onClose={() => { setSelectedBlock(null); setSheetOpen(false); }} onSaved={() => { void load(); void loadFields(selectedId); }} />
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
                  <button className="flex w-full items-center justify-between px-3 py-3 text-left" type="button" onClick={() => { setSelectedBlock({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setSheetOpen(false); setQuery(""); }}>
                    <span>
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
              <select className="w-full rounded border border-black/10 px-3 py-2 text-base" value={selectedId} onChange={(e) => { setSelectedId(e.target.value); setShowAll(false); setSelectedBlock(null); }}>
                {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
              <FieldFilters hideActions query={query} crop={crop} year={year} crops={uniqueValues(fields?.geojson ?? null, "crop")} years={[...new Set([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")])].sort()} onQuery={setQuery} onCrop={setCrop} onYear={(value) => { setYear(value); void loadFields(selectedId, value); }} onNewYear={() => void createYear()} onDeleteYear={() => void deleteYear()} onExportYear={() => void exportYear()} />
              <ul className="divide-y divide-black/10">
                {(filtered.features ?? []).map((feature) => {
                  const id = String(feature.properties?.field_id ?? feature.id ?? "");
                  return (
                    <li key={id}>
                      <button className="flex w-full items-center justify-between py-3 text-left" type="button" onClick={() => { setSelectedBlock({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setMenu(false); }}>
                        <span>
                          <span className="block font-medium">{String(feature.properties?.local_name || feature.properties?.block_name)}</span>
                          <span className="text-xs text-black/50">{String(feature.properties?.block_name)}</span>
                        </span>
                        <span className="text-sm">{String(feature.properties?.area_dka ?? "")} дка</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <details className="rounded border border-black/10 p-2">
                <summary className="text-sm">Година</summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={() => void createYear()}>Нова година</button>
                  <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={() => void exportYear()} disabled={!year}>Експорт</button>
                  <button className="rounded border border-red-200 px-3 py-2 text-sm text-red-700" type="button" onClick={() => void deleteYear()} disabled={!year}>Изтрий година</button>
                </div>
              </details>
            </div>
            ) : (
            <div className="space-y-4 p-3">
              <form className="space-y-2 rounded-lg border border-black/10 p-3" onSubmit={createClient}>
                <h2 className="text-sm">Ново стопанство</h2>
                <input className="w-full rounded border border-black/10 px-3 py-2 text-base" placeholder="Име" value={clientName} onChange={(e) => setClientName(e.target.value)} required />
                <input className="w-full rounded border border-black/10 px-3 py-2 text-base" placeholder="Село" value={village} onChange={(e) => setVillage(e.target.value)} />
                <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy}>Създай</button>
              </form>
              <div className="flex flex-wrap gap-2 text-sm">
                <button className="rounded border border-black/10 px-3 py-2" type="button" onClick={() => void renameFarm()}>Преименувай</button>
                <button className="rounded bg-[#234237] px-3 py-2 text-white" type="button" onClick={() => void openDiary()}>Дневник</button>
                <button className="rounded border border-red-200 px-3 py-2 text-red-700" type="button" onClick={() => void removeFarm()}>Изтрий стопанство</button>
              </div>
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
                        <li key={item.id} className="py-2 text-sm">
                          <div className="flex items-baseline justify-between gap-3">
                            <div className="font-medium">{item.who}</div>
                            <div className="text-xs text-black/50">{new Date(item.created_at).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}</div>
                          </div>
                          <div className="text-black/70">{showAll && item.farm ? `${item.farm} · ` : ""}{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </section>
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
              <form className="space-y-2 rounded-lg border border-black/10 p-3" onSubmit={addAccount}>
                <h2 className="text-sm">Профил за {selected?.name ?? "стопанството"}</h2>
                <input className="w-full rounded border border-black/10 px-3 py-2 text-base" placeholder="Кой е" value={label} onChange={(e) => setLabel(e.target.value)} />
                <input className="w-full rounded border border-black/10 px-3 py-2 text-base" type="email" placeholder="Имейл" value={email} onChange={(e) => setEmail(e.target.value)} required />
                <input className="w-full rounded border border-black/10 px-3 py-2 text-base" type="text" placeholder="Парола" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
                <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy || !selectedId}>Дай достъп</button>
              </form>
              {people.length > 0 ? (
                <div className="space-y-3 rounded-lg border border-black/10 p-3">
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
                          <input className="min-w-0 flex-1 rounded border border-black/10 px-2 py-2 text-base" name="password" placeholder="Нова парола" required minLength={6} />
                          <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white" disabled={busy}>Смени</button>
                        </form>
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
              {error ? <p className="text-sm text-red-700">{error}</p> : null}
              <p className="text-xs text-black/50">За икона на началния екран: на iPhone Сподели → Добави към началния екран. На Android менюто на браузъра → Добави към началния екран.</p>
            </div>
            )}
          </div>
        </div>
      ) : null}
      {diary ? <FarmDiary rows={diary} onClose={() => setDiary(null)} onDownload={() => downloadReport(`${selected?.name ?? "otchet"}.csv`, diary as Record<string, string | number | null>[])} /> : null}
      <header className="hidden items-center justify-between border-b border-black/10 px-4 py-4 sm:px-6 lg:flex">
        <div><p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Админ</p><h1 className="mt-1 text-2xl">Стопанства</h1></div>
        <div className="flex items-center gap-3">
          <select className="rounded border border-black/10 bg-white px-3 py-2 text-sm" value={selectedId} onChange={(e) => { setSelectedId(e.target.value); setShowAll(false); setSelectedBlock(null); }}>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select>
          <button className="text-sm underline" onClick={() => void getSupabaseBrowserClient()?.auth.signOut().then(() => router.replace("/"))}>Изход</button>
        </div>
      </header>
      <div className="hidden lg:block"><CropBar data={filtered} /></div>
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
              onCrop={setCrop}
              onYear={(value) => { setYear(value); void loadFields(selectedId, value); }}
              onNewYear={() => void createYear()}
              onDeleteYear={() => void deleteYear()}
              onExportYear={() => void exportYear()}
            />
            {query && matches.length > 0 ? (
              <ul className="absolute z-10 mt-1 w-full rounded border border-black/10 bg-white text-sm shadow">
                {matches.map((feature) => {
                  const id = String(feature.properties?.field_id ?? feature.id ?? "");
                  return (
                    <li key={id}>
                      <button className="w-full px-3 py-2 text-left hover:bg-black/5" type="button" onClick={() => { setSelectedBlock({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setQuery(""); }}>
                        {String(feature.properties?.block_name)} · {String(feature.properties?.area_dka ?? "")} дка
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
          <div className="grid gap-4 xl:grid-cols-[22rem_1fr_22rem]">
            {selectedBlock ? (
              <FieldHistoryPanel fieldId={selectedBlock.id} name={selectedBlock.name} areaDka={selectedBlock.areaDka} season={year} onClose={() => setSelectedBlock(null)} onSaved={() => { void load(); void loadFields(selectedId); }} />
            ) : (
              <p className="hidden text-sm text-black/50 xl:block">Кликни блок, за да видиш обработките.</p>
            )}
            {!mobile ? <FieldMap data={filtered} highlightId={selectedBlock?.id} clientId={selectedId} onSelect={setSelectedBlock} onChanged={() => void loadFields(selectedId)} /> : <div className="h-[32rem]" />}
            <div className="max-h-[70vh] overflow-auto rounded-lg border border-black/10 bg-white/70 p-3">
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
                    <li key={item.id} className="py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="font-medium">{item.who}</div>
                        <div className="text-xs text-black/50">{new Date(item.created_at).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}</div>
                      </div>
                      <div className="text-black/70">{showAll && item.farm ? `${item.farm} · ` : ""}{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
        </div>
        <div className="grid gap-4 border-t border-black/10 pt-4 lg:grid-cols-3">
<form className="space-y-2 rounded-lg border border-black/10 bg-white/70 p-3" onSubmit={createClient}>
            <h2 className="text-sm">Ново стопанство</h2>
            <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" placeholder="Име" value={clientName} onChange={(e) => setClientName(e.target.value)} required />
            <input className="w-full rounded border border-black/10 px-3 py-2 text-sm" placeholder="Село" value={village} onChange={(e) => setVillage(e.target.value)} />
            <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy}>Създай</button>
          </form>
          <div className="flex flex-wrap gap-3 text-sm">
            <button className="underline" type="button" onClick={() => void renameFarm()}>Преименувай</button>
            <button className="underline" type="button" onClick={() => void exportReport()}>Отчет</button>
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
      </section>
    </main>
  );
}
