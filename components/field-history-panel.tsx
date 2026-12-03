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
  who: string | null;
};

type Visit = {
  id: string;
  visit_date: string;
  observation: string | null;
  recommendation: string | null;
  photos: string[] | null;
  who: string | null;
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

function bgDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return day && month && year ? `${day}.${month}.${year}` : value;
}

export function FieldHistoryPanel({ fieldId, name, areaDka, onClose, onSaved }: Props) {
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [clientId, setClientId] = useState("");
  const [crop, setCrop] = useState("");
  const [cropSeason, setCropSeason] = useState("");
  const [localName, setLocalName] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState("");

  async function load() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data, error: loadError } = await supabase.rpc("field_history", { p_field_id: fieldId });
    if (loadError) {
      setError(loadError.message);
      return;
    }
    const history = data as {
      treatments: Treatment[];
      visits: Visit[];
      crop: string | null;
      crop_season: string | null;
      local_name: string | null;
      client_id: string;
    };
    setTreatments(history.treatments ?? []);
    setVisits(history.visits ?? []);
    setCrop(history.crop ?? "");
    setCropSeason(history.crop_season ?? "");
    setLocalName(history.local_name ?? "");
    setClientId(history.client_id ?? "");
    const paths = (history.visits ?? []).flatMap((visit) => visit.photos ?? []);
    if (paths.length > 0) {
      const signed = await supabase.storage.from("visit-photos").createSignedUrls(paths, 3600);
      const next: Record<string, string> = {};
      signed.data?.forEach((item) => {
        if (item.path && item.signedUrl) next[item.path] = item.signedUrl;
      });
      setPhotos(next);
    } else {
      setPhotos({});
    }
    setError("");
  }

  useEffect(() => {
    void load();
  }, [fieldId]);

  async function uploadFiles(files: FileList | null) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !files || !clientId) return [];
    const paths: string[] = [];
    for (const file of Array.from(files)) {
      const path = `${clientId}/${fieldId}/${crypto.randomUUID()}-${file.name}`;
      const { error: uploadError } = await supabase.storage.from("visit-photos").upload(path, file);
      if (uploadError) throw new Error(uploadError.message);
      paths.push(path);
    }
    return paths;
  }

  async function saveLocalName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    const { error: saveError } = await supabase.rpc("set_field_name", {
      p_field_id: fieldId,
      p_local_name: localName,
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setDone("Името е записано.");
    onSaved?.();
  }

  async function saveCrop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    const { error: saveError } = await supabase.rpc("set_field_crop", {
      p_field_id: fieldId,
      p_crop: crop,
      p_season: cropSeason,
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setDone("Културата е записана.");
    onSaved?.();
  }

  async function addTreatment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const values = new FormData(form);
    setBusy(true);
    setError("");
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
    if (saveError) { setError(saveError.message); return; }
    form.reset();
    setDone("Записано.");
    await load();
    onSaved?.();
  }

  async function saveTreatment(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    const { error: saveError } = await supabase.rpc("update_treatment", {
      p_id: id,
      p_season: String(values.get("season") ?? ""),
      p_operation_type: String(values.get("operation") ?? ""),
      p_product: String(values.get("product") ?? ""),
      p_norm: String(values.get("norm") ?? ""),
      p_treatment_date: String(values.get("date") ?? today()),
      p_notes: String(values.get("notes") ?? ""),
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setEditing("");
    setDone("Поправено.");
    await load();
  }

  async function removeTreatment(id: string) {
    if (!confirm("Да изтрия тази обработка?")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("delete_treatment", { p_id: id });
    if (saveError) { setError(saveError.message); return; }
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
    try {
      const uploaded = await uploadFiles(form.querySelector<HTMLInputElement>("input[type=file]")?.files ?? null);
      const { error: saveError } = await supabase.rpc("add_visit", {
        p_field_id: fieldId,
        p_visit_date: String(values.get("date") ?? today()),
        p_observation: String(values.get("observation") ?? ""),
        p_recommendation: String(values.get("recommendation") ?? ""),
        p_photos: uploaded,
      });
      setBusy(false);
      if (saveError) { setError(saveError.message); return; }
      form.reset();
      setDone("Записано.");
      await load();
      onSaved?.();
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : "Снимката не мина.");
    }
  }

  async function saveVisit(event: FormEvent<HTMLFormElement>, visit: Visit) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    try {
      const uploaded = await uploadFiles(form.querySelector<HTMLInputElement>("input[type=file]")?.files ?? null);
      const { error: saveError } = await supabase.rpc("update_visit", {
        p_id: visit.id,
        p_visit_date: String(values.get("date") ?? today()),
        p_observation: String(values.get("observation") ?? ""),
        p_recommendation: String(values.get("recommendation") ?? ""),
        p_photos: [...(visit.photos ?? []), ...uploaded],
      });
      setBusy(false);
      if (saveError) { setError(saveError.message); return; }
      setEditing("");
      setDone("Поправено.");
      await load();
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : "Снимката не мина.");
    }
  }

  async function removeVisit(id: string) {
    if (!confirm("Да изтрия тази визита?")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("delete_visit", { p_id: id });
    if (saveError) { setError(saveError.message); return; }
    await load();
    onSaved?.();
  }

  return (
    <aside className="flex h-auto max-h-[32rem] flex-col overflow-hidden rounded-lg border border-black/10 bg-white sm:h-[32rem]">
      <div className="flex items-start justify-between gap-3 border-b border-black/10 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg">{name}</h2>
          <p className="text-sm text-black/60">{areaDka != null ? `${areaDka} дка` : "Без площ"}</p>
          <form className="mt-2 flex gap-2" onSubmit={saveLocalName}>
            <input
              className="min-w-0 flex-1 rounded border border-black/10 px-2 py-1 text-sm"
              placeholder="Твое име"
              value={localName}
              onChange={(event) => setLocalName(event.target.value)}
            />
            <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white" disabled={busy}>Запиши</button>
          </form>
        </div>
        <button className="text-sm underline" type="button" onClick={onClose}>Затвори</button>
      </div>
      <div className="flex-1 space-y-4 overflow-auto p-4">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
        <form className="grid grid-cols-2 gap-2" onSubmit={saveCrop}>
          <input className="rounded border border-black/10 px-2 py-1 text-sm" placeholder="Култура" value={crop} onChange={(e) => setCrop(e.target.value)} />
          <input className="rounded border border-black/10 px-2 py-1 text-sm" placeholder="Сезон" value={cropSeason} onChange={(e) => setCropSeason(e.target.value)} />
          <button className="col-span-2 rounded bg-[#234237] px-3 py-1 text-sm text-white" disabled={busy}>Запиши културата</button>
        </form>
        <section>
          <h3 className="text-sm">Обработки</h3>
          {treatments.length === 0 ? <p className="mt-1 text-sm text-black/50">Няма.</p> : null}
          <ul className="mt-2 space-y-2">
            {treatments.map((item) => (
              <li key={item.id} className="rounded border border-black/5 px-3 py-2 text-sm">
                {editing === item.id ? (
                  <form className="space-y-2" onSubmit={(event) => void saveTreatment(event, item.id)}>
                    <input className="w-full rounded border border-black/10 px-2 py-1" name="date" type="date" defaultValue={item.treatment_date} required />
                    <input className="w-full rounded border border-black/10 px-2 py-1" name="operation" defaultValue={item.operation_type} required />
                    <input className="w-full rounded border border-black/10 px-2 py-1" name="product" defaultValue={item.product ?? ""} />
                    <input className="w-full rounded border border-black/10 px-2 py-1" name="norm" defaultValue={item.norm ?? ""} />
                    <input className="w-full rounded border border-black/10 px-2 py-1" name="season" defaultValue={item.season} />
                    <textarea className="w-full rounded border border-black/10 px-2 py-1" name="notes" defaultValue={item.notes ?? ""} rows={2} />
                    <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white">Запази</button>
                  </form>
                ) : (
                  <>
                    <div className="font-medium">{bgDate(item.treatment_date)} · {item.operation_type}</div>
                    <div className="text-black/70">{[item.product, item.norm].filter(Boolean).join(" · ") || "Без препарат"}</div>
                    {item.notes ? <div className="mt-1">{item.notes}</div> : null}
                    <div className="mt-1 text-xs text-black/50">{item.who || "Без име"}</div>
                    <div className="mt-1 flex gap-3 text-xs">
                      <button className="underline" type="button" onClick={() => setEditing(item.id)}>Промени</button>
                      <button className="text-red-700 underline" type="button" onClick={() => void removeTreatment(item.id)}>Изтрий</button>
                    </div>
                  </>
                )}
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
                {editing === item.id ? (
                  <form className="space-y-2" onSubmit={(event) => void saveVisit(event, item)}>
                    <input className="w-full rounded border border-black/10 px-2 py-1" name="date" type="date" defaultValue={item.visit_date} required />
                    <textarea className="w-full rounded border border-black/10 px-2 py-1" name="observation" defaultValue={item.observation ?? ""} rows={2} />
                    <textarea className="w-full rounded border border-black/10 px-2 py-1" name="recommendation" defaultValue={item.recommendation ?? ""} rows={2} />
                    <input className="w-full text-sm" type="file" accept="image/*" multiple />
                    <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white">Запази</button>
                  </form>
                ) : (
                  <>
                    <div className="font-medium">{bgDate(item.visit_date)}</div>
                    {item.observation ? <div className="mt-1">{item.observation}</div> : null}
                    {item.recommendation ? <div className="mt-1 text-black/70">Препоръка: {item.recommendation}</div> : null}
                    {(item.photos ?? []).length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(item.photos ?? []).map((path) => photos[path] ? <a key={path} href={photos[path]} target="_blank" rel="noreferrer"><img className="h-16 w-16 rounded object-cover" src={photos[path]} alt="" /></a> : null)}
                      </div>
                    ) : null}
                    <div className="mt-1 text-xs text-black/50">{item.who || "Без име"}</div>
                    <div className="mt-1 flex gap-3 text-xs">
                      <button className="underline" type="button" onClick={() => setEditing(item.id)}>Промени</button>
                      <button className="text-red-700 underline" type="button" onClick={() => void removeVisit(item.id)}>Изтрий</button>
                    </div>
                  </>
                )}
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
          <input className="w-full text-sm" type="file" accept="image/*" multiple />
          <button className="rounded bg-[#234237] px-3 py-1 text-sm text-white" type="submit" disabled={busy}>Запиши</button>
        </form>
      </div>
    </aside>
  );
}
