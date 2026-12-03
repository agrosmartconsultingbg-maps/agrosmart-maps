"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { ZipUpload } from "@/components/zip-upload";
import type { FieldCollection } from "@/types/fields";

type ClientRow = { id: string; name: string; village: string | null };

export default function MapPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [fields, setFields] = useState<FieldCollection | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [clientId, setClientId] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function loadClients() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("my_clients");
    if (loadError) { setError(loadError.message); return; }
    const rows = (data ?? []) as ClientRow[];
    setClients(rows);
    setClientId((current) => current || rows[0]?.id || "");
  }

  async function loadFields(id: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !id) return;
    const { data, error: loadError } = await supabase.rpc("my_fields_geojson", { p_client_id: id });
    if (loadError) { setError(loadError.message); return; }
    const collection = data as GeoJSON.FeatureCollection;
    setFields({
      geojson: collection,
      blocks: collection.features.map((feature) => ({
        name: String(feature.properties?.block_name ?? "Блок"),
        areaDka: Number(feature.properties?.area_dka ?? 0),
      })),
    });
  }

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/"); return; }
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) { router.replace("/"); return; }
      const { data: role } = await supabase.rpc("my_role");
      const admin = role === "admin";
      setIsAdmin(admin);
      setReady(true);
      if (admin) void loadClients();
      else {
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
      }
    });
  }, [router]);

  useEffect(() => {
    if (ready && isAdmin && clientId) void loadFields(clientId);
  }, [ready, isAdmin, clientId]);

  async function signOut() {
    await getSupabaseBrowserClient()?.auth.signOut();
    router.replace("/");
  }

  const selected = clients.find((client) => client.id === clientId);
  if (!ready) return <main className="p-6 text-sm">Зареждам...</main>;

  return (
    <main className="min-h-screen">
      <header className="flex items-center justify-between border-b border-black/10 px-6 py-4">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">Агро Смарт Консултинг</p>
          <h1 className="mt-1 text-2xl">{isAdmin ? "Карта на полета" : "Моите ниви"}</h1>
        </div>
        <div className="flex items-center gap-4">
          {isAdmin ? <a className="text-sm underline" href="/admin">Админ</a> : null}
          <button className="text-sm underline" onClick={() => void signOut()}>Изход</button>
        </div>
      </header>
      <section className={isAdmin ? "grid gap-6 p-6 lg:grid-cols-[22rem_1fr]" : "p-6"}>
        {isAdmin ? (
          <div className="space-y-4">
            <label className="block text-sm">Клиент
              <select className="mt-1 w-full rounded border border-black/10 bg-white px-3 py-2" value={clientId} onChange={(event) => { setSaved(""); setClientId(event.target.value); }}>
                {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
            </label>
            <ZipUpload onLoaded={async (result) => {
              setFields(result); setSaved("");
              const supabase = getSupabaseBrowserClient();
              if (!supabase || !clientId) return;
              const { error: saveError, data } = await supabase.rpc("import_fields", { p_client_id: clientId, p_features: result.geojson.features });
              if (saveError) { setError(saveError.message); return; }
              setError("");
              setSaved(`Записани ${data} ниви за ${selected?.name ?? "клиента"}.`);
              await loadFields(clientId);
            }} />
            {saved ? <p className="text-sm text-[#234237]">{saved}</p> : null}
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
          </div>
        ) : null}
        <div>
          {!isAdmin && fields && fields.blocks.length === 0 ? <p className="mb-4 text-sm">Още няма качени ниви.</p> : null}
          {!isAdmin && error ? <p className="mb-4 text-sm text-red-700">{error}</p> : null}
          <FieldMap data={fields?.geojson ?? null} />
        </div>
      </section>
    </main>
  );
}
