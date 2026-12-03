"use client";

import { FormEvent, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Treatment = {
  id: string;
  season: string;
  operation_type: string;
  product: string | null;
  norm: string | null;
  treatment_date: string;
  notes: string | null;
};

type Visit = {
  id: string;
  visit_date: string;
  observation: string | null;
  recommendation: string | null;
};

type Props = {
  fieldId: string;
  name: string;
  areaDka: number | null;
  onClose: () => void;
  onSaved?: () => void;
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function FieldHistoryPanel({ fieldId, name, areaDka, onClose, onSaved }: Props) {
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("field_history", { p_field_id: fieldId });
    if (loadError) {
      setError(loadError.message);
      return;
    }
    const history = data as { treatments: Treatment[]; visits: Visit[] };
    setTreatments(history.treatments ?? []);
    setVisits(history.visits ?? []);
    setError("");
  }

  useEffect(() => {
    void load();
  }, [fieldId]);

  async function addTreatment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    setDone("");
    const { error: saveError } = await supabase.rpc("add_treatment", {
      p_field_id: fieldId,
      p_season: String(values.get("season") ?? ""),
      p_operation_type: String(values.get("operation") ?? ""),
      p_product: String(values.get("product") ?? ""),
      p_norm: String(values.get("norm") ?? ""),
      p_treatment_date: String(values.get("date") ?? today()),
      p_notes: String(values.get("notes") ?? ""),
    });
    setBusy(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    form.reset();
    setDone("Записано.");
    await load();
    onSaved?.();
  }

  async function addVisit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    setDone("");
    const { error: saveError } = await supabase.rpc("add_visit", {
      p_field_id: fieldId,
      p_visit_date: String(values.get("date") ?? today()),
      p_observation: String(values.get("observation") ?? ""),
      p_recommendation: String(values.get("recommendation") ?? ""),
    });
    setBusy(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    form.reset();
    setDone("Записано.");
    await load();
    onSaved?.();
  }

  return (
    <aside className="flex h-[32rem] flex-col overflow-hidden rounded-lg border border-black/10 bg-white">
      <div className="flex items-start justify-between gap-3 border-b border-black/10 px-4 py-3">
        <div>
          <h2 className="text-lg">{name}</h2>
          <p className="text-sm text-black/60">{areaDka != null ? `${areaDka} дка` : "Без площ"}</p>
        </div>
        <button className="text-sm underline" type="button" onClick={onClose}>Затвори</button>
      </div>
      <div className="flex-1 space-y-4 overflow-auto p-4">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
        <section>
          <h3 className="text-sm">Обработки</h3>
          {treatments.length === 0 ? <p className="mt-1 text-sm text-black/50">Няма.</p> : null}
          <ul className="mt-2 space-y-2">
            {treatments.map((item) => (
              <li key={item.id} className="rounded border border-black/5 px-3 py-2 text-sm">
                <div className="font-medium">{item.treatment_date} · {item.operation_type}</div>
                <div className="text-black/70">{[item.product, item.norm].filter(Boolean).join(" · ") || "Без препарат"}</div>
                {item.notes ? <div className="mt-1">{item.notes}</div> : null}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="text-sm">Визити</h3>
          {visits.length === 0 ? <p className="mt-1 text-sm text-black/50">Няма.</p> : null}
          <ul className="mt-2 space-y-2">
            {visits.map((item) => (
              <li key={item.id} className="rounded border border-black/5 px-3 py-2 text-sm">
                <div className="font-medium">{item.visit_date}</div>
                {item.observation ? <div className="mt-1">{item.observation}</div> : null}
                {item.recommendation ? <div className="mt-1 text-black/70">Препоръка: {item.recommendation}</div> : null}
              </li>
            ))}
          </ul>
        </section>
        <form className="space-y-2 rounded border border-black/10 p-3" onSubmit={addTreatment}>
          <h3 className="text-sm">Нова обработка</h3>
          <input className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="date" type="date" defaultValue={today()} required />
          <input className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="operation" placeholder="Вид (пръскане, торене)" required />
          <input className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="product" placeholder="Препарат" />
          <input className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="norm" placeholder="Норма" />
          <input className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="season" placeholder="Сезон" />
          <textarea className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="notes" placeholder="Бележка" rows={2} />
          <button className="rounded bg-[#234237] px-3 py-1 text-sm text-white" type="submit" disabled={busy}>Запиши</button>
        </form>
        <form className="space-y-2 rounded border border-black/10 p-3" onSubmit={addVisit}>
          <h3 className="text-sm">Нова визита</h3>
          <input className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="date" type="date" defaultValue={today()} required />
          <textarea className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="observation" placeholder="Наблюдение" rows={2} />
          <textarea className="w-full rounded border border-black/10 px-2 py-1 text-sm" name="recommendation" placeholder="Препоръка" rows={2} />
          <button className="rounded bg-[#234237] px-3 py-1 text-sm text-white" type="submit" disabled={busy}>Запиши</button>
        </form>
      </div>
    </aside>
  );
}
