"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { FieldHistoryPanel } from "@/components/field-history-panel";
import { FieldFilters } from "@/components/field-filters";
import { OfflineBanner } from "@/components/offline-banner";
import { downloadReport, downloadYearReport } from "@/lib/report";
import { filterFields, nextSeason, uniqueValues } from "@/lib/field-filter";
import { CropBar } from "@/components/crop-bar";
import { readCache, saveCache } from "@/lib/offline";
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
  const filtered = filterFields(fields?.geojson ?? null, query, crop, year);
  const matches = filtered.features.slice(0, 8);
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
      if (!cached) { setError(loadError?.message ?? "Няма връзка"); return; }
      geojson = cached;
      setError("Офлайн. Показвам запазените ниви.");
    } else {
      saveCache("my-fields", geojson);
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

  async function loadActivity() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data } = await supabase.rpc("recent_activity");
    setActivity((data ?? []) as ActivityRow[]);
  }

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

  async function exportReport() {
    const supabase = getSupabaseBrowserClient();
    const reportClient = clientId || activity[0]?.client_id;
    if (!supabase || !reportClient) return;
    const { data, error: reportError } = await supabase.rpc("farm_report", { p_client_id: reportClient });
    if (reportError) {
      setError(reportError.message);
      return;
    }
    downloadReport("otchet.csv", (data ?? []) as Record<string, string | number | null>[]);
  }

  if (!ready) return <main className="p-6 text-sm">Зареждам...</main>;

  return (
    <main className="min-h-screen">
      <OfflineBanner />
      <header className="flex items-center justify-between border-b border-black/10 px-4 py-4 sm:px-6">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Агро Смарт Консултинг</p>
          <h1 className="mt-1 text-2xl">Моите ниви</h1>
        </div>
        <div className="flex gap-3">
          <button className="text-sm underline" onClick={() => void exportReport()}>Отчет</button>
          <button className="text-sm underline" onClick={() => void signOut()}>Изход</button>
        </div>
      </header>
      <CropBar data={filtered} />
      <section className="space-y-4 p-4 sm:p-6">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {fields && fields.blocks.length === 0 ? <p className="text-sm">Още няма качени ниви.</p> : null}
        <div className="relative">
          <FieldFilters
            query={query}
            crop={crop}
            year={year}
            crops={uniqueValues(fields?.geojson ?? null, "crop")}
            years={[...new Set([...extraYears, ...uniqueValues(fields?.geojson ?? null, "crop_season")])].sort()}
            onQuery={setQuery}
            onCrop={setCrop}
            onYear={(value) => { setYear(value); void loadFields(clientId, value); }}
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
                    <button className="w-full px-3 py-2 text-left hover:bg-black/5" type="button" onClick={() => { setSelected({ id, name: String(feature.properties?.block_name), areaDka: Number(feature.properties?.area_dka ?? 0) }); setQuery(""); }}>
                      {String(feature.properties?.block_name)} · {String(feature.properties?.area_dka ?? "")} дка
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
        <div className="grid gap-4 xl:grid-cols-[22rem_1fr_22rem]">
          {selected ? (
            <FieldHistoryPanel fieldId={selected.id} name={selected.name} areaDka={selected.areaDka} season={year} onClose={() => setSelected(null)} onSaved={() => { void loadActivity(); void loadFields(); }} />
          ) : (
            <p className="text-sm text-black/50">Кликни блок, за да видиш историята.</p>
          )}
          <FieldMap data={filtered} highlightId={selected?.id} clientId={clientId} onSelect={setSelected} onChanged={() => void loadFields()} />
          <div className="max-h-[70vh] overflow-auto rounded-lg border border-black/10 bg-white/70 p-3">
            <h2 className="text-sm">Записи за стопанството</h2>
            {activity.length === 0 ? <p className="mt-2 text-sm text-black/50">Още няма.</p> : null}
            {Object.entries(groups).map(([day, items]) => (
              <section key={day} className="mt-3">
                <h3 className="text-xs uppercase tracking-wide text-black/50">{day}</h3>
                <ul className="mt-1 divide-y divide-black/5">
                  {items.map((item) => (
                    <li key={item.id} className="py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="font-medium">{item.who}</div>
                        <div className="text-xs text-black/50">{new Date(item.created_at).toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}</div>
                      </div>
                      <div className="text-black/70">{item.block ? `${item.block}: ` : ""}{item.summary.replace(/^[^:]+:\s*/, "")}</div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
