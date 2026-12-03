"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import type { FieldCollection } from "@/types/fields";

export default function MapPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [fields, setFields] = useState<FieldCollection | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/"); return; }
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) { router.replace("/"); return; }
      const { data: role } = await supabase.rpc("my_role");
      if (role === "admin") { router.replace("/admin"); return; }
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
      <section className="p-6">
        {error ? <p className="mb-4 text-sm text-red-700">{error}</p> : null}
        {fields && fields.blocks.length === 0 ? <p className="mb-4 text-sm">Още няма качени ниви.</p> : null}
        <FieldMap data={fields?.geojson ?? null} />
      </section>
    </main>
  );
}
