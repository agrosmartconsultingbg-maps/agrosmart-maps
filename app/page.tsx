"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { FieldMap } from "@/components/field-map";
import { ZipUpload } from "@/components/zip-upload";
import type { FieldCollection } from "@/types/fields";

export default function HomePage() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [fields, setFields] = useState<FieldCollection | null>(null);
  const [email, setEmail] = useState("agrosmartconsultingbg@gmail.com");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function loadFields() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("my_fields_geojson");
    if (loadError) {
      setError(loadError.message);
      return;
    }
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
    if (!supabase) {
      setReady(true);
      return;
    }
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
      if (data.session) void loadFields();
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) void loadFields();
      else setFields(null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function signIn() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setError("");
    const { error: signError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (signError) setError(signError.message);
  }

  async function signOut() {
    await getSupabaseBrowserClient()?.auth.signOut();
  }

  return (
    <main className="min-h-screen">
      <header className="flex items-center justify-between border-b border-black/10 px-6 py-4">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-[#234237]">
            Агро Смарт Консултинг
          </p>
          <h1 className="mt-1 text-2xl">Карта на полета</h1>
        </div>
        {session ? (
          <button className="text-sm underline" onClick={() => void signOut()}>
            Изход
          </button>
        ) : null}
      </header>
      <section className="grid gap-6 p-6 lg:grid-cols-[22rem_1fr]">
        {!ready ? <p className="text-sm">Зареждам...</p> : null}
        {ready && !session ? (
          <form
            className="space-y-3 rounded-lg border border-black/10 bg-white/70 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void signIn();
            }}
          >
            <p className="text-sm">Влез, за да се запишат нивите.</p>
            <input
              className="w-full rounded border border-black/10 px-3 py-2"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <input
              className="w-full rounded border border-black/10 px-3 py-2"
              type="password"
              placeholder="Парола"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button className="rounded bg-[#234237] px-4 py-2 text-sm text-white" type="submit">
              Вход
            </button>
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
          </form>
        ) : null}
        {session ? (
          <ZipUpload
            onLoaded={async (result) => {
              setFields(result);
              const supabase = getSupabaseBrowserClient();
              if (!supabase) return;
              const { error: saveError } = await supabase.rpc("import_fields", {
                p_features: result.geojson.features,
              });
              if (saveError) {
                setError(saveError.message);
                return;
              }
              await loadFields();
            }}
          />
        ) : null}
        <FieldMap data={fields?.geojson ?? null} />
      </section>
      {error && session ? <p className="px-6 pb-6 text-sm text-red-700">{error}</p> : null}
    </main>
  );
}
