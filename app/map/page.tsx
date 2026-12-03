"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { FieldHistoryPanel } from "@/components/field-history-panel";
import type { FieldCollection } from "@/types/fields";

type SelectedField = { id: string; name: string; areaDka: number | null };
type ActivityRow = {
  id: string;
  created_at: string;
  summary: string;
  who: string;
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

export default function MapPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [fields, setFields] = useState<FieldCollection | null>(null);
  const [selected, setSelected] = useState<SelectedField | null>(null);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [error, setError] = useState("");
  const groups = activity.reduce<Record<string, ActivityRow[]>>((acc, item) => {
    const key = dayLabel(item.created_at);
    acc[key] = acc[key] ?? [];
    acc[key].push(item);
    return acc;
  }, {});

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
      const { data: collection, error: loadError } = await supabase.rpc("my_fields_geojson");
      if (loadError) setError(loadError.message);
      else {
        const geojson = collection as GeoJSON.FeatureCollection;
        setFields({
          geojson,
          blocks: geojson.features.map((feature) => ({
            name: String(feature.properties?.block_name ?? "Блок"),
            areaDka: Number(feature.properties?.area_dka ?? 0),
          })),
        });
      }
      await loadActivity();
      setReady(true);
    });
  }, [router]);

  async function signOut() {
    await getSupabaseBrowserClient()?.auth.signOut();
    router.replace("/");
  }

  if (!ready) return <main className="p-6 text-sm">Зареждам...</main>;

  return (
    <main className="min-h-screen">
      <header className="flex items-center justify-between border-b border-black/10 px-6 py-4">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Агро Смарт Консултинг</p>
          <h1 className="mt-1 text-2xl">Моите ниви</h1>
        </div>
        <button className="text-sm underline" onClick={() => void signOut()}>Изход</button>
      </header>
      <section className="space-y-4 p-6">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {fields && fields.blocks.length === 0 ? <p className="text-sm">Още няма качени ниви.</p> : null}
        <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
          <FieldMap data={fields?.geojson ?? null} onSelect={setSelected} />
          {selected ? (
            <FieldHistoryPanel
              fieldId={selected.id}
              name={selected.name}
              areaDka={selected.areaDka}
              onClose={() => setSelected(null)}
              onSaved={() => void loadActivity()}
            />
          ) : (
            <p className="text-sm text-black/50">Кликни блок, за да видиш историята.</p>
          )}
        </div>
        <div className="max-h-80 overflow-auto rounded-lg border border-black/10 bg-white/70 p-3">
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
      </section>
    </main>
  );
}
