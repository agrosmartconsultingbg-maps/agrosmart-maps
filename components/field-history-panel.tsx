"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { historyKey, keepSigned, urlsFor } from "@/lib/field-cache";
import { dropQueued, online, queueJob, readCache, saveBlob, saveCache, updateQueued, type OfflineFile } from "@/lib/offline";
import { StockPick } from "@/components/warehouse-panel";
import type { PlanProgress } from "@/components/plan-bar";

const COLORS = ["#FF1A1A", "#FF7A00", "#FFE100", "#00C853", "#0084FF", "#7A00FF", "#FF2D8A"];
const CROPS = ["Пшеница", "Ечемик", "Слънчоглед", "Царевица", "Рапица", "Кариандър", "Люцерна"];

const MENU = [
  { name: "Почвообработка", items: ["Оран", "Дискуване", "Култивиране", "Фрезоване", "Валиране", "Брануване", "Окопаване", "Сеитба"] },
  { name: "Торене", items: ["Предсеитбено", "Основно торене", "Корегиращо торене", "Оборска тор", "Варуване"] },
  { name: "Пръскане", items: ["Хербицид", "Фунгицид", "Инсектицид", "Листна тор", "Растежен регулатор", "Десикант", "Третиране на семена", "Друг вид"] },
  { name: "Други", items: ["Поливане", "Жътва", "Косене", "Балиране", "Друго"] },
];

function splitOperation(value?: string) {
  const text = value ?? "";
  const group = MENU.find((item) => text.startsWith(item.name));
  if (!group) return { group: MENU[0].name, item: MENU[0].items[0] };
  const item = group.items.find((name) => text.includes(name)) ?? group.items[0];
  return { group: group.name, item };
}

function OperationPick({ value }: { value?: string }) {
  const start = splitOperation(value);
  const [group, setGroup] = useState(value ? start.group : "");
  const [item, setItem] = useState(value ? start.item : "");
  const current = MENU.find((entry) => entry.name === group);

  function chooseGroup(next: string) {
    const found = MENU.find((entry) => entry.name === next);
    if (!found) return;
    setGroup(found.name);
    setItem(found.items[0]);
  }

  return (
    <div className="space-y-2">
      <select className="w-full rounded border border-black/10 px-2 py-1 text-sm" value={group} onChange={(event) => chooseGroup(event.target.value)}>
        <option value="">Избери обработка</option>
        {MENU.map((entry, index) => <option key={entry.name} value={entry.name}>{index + 1}. {entry.name}</option>)}
      </select>
      {current ? (
        <select className="w-full rounded border border-black/10 px-2 py-1 text-sm" value={item} onChange={(event) => setItem(event.target.value)}>
          {current.items.map((name) => <option key={name}>{name}</option>)}
        </select>
      ) : null}
      <input type="hidden" name="operation" value={group && item ? `${group} · ${item}` : ""} />
    </div>
  );
}

type Treatment = {
  id: string;
  season: string;
  operation_type: string;
  product: string | null;
  norm: string | null;
  treatment_date: string;
  notes: string | null;
  bbch: string | null;
  area_dka: number | null;
  wind: string | null;
  temp_c: string | null;
  humidity: string | null;
  yield_kg: number | null;
  phi_days: number | null;
  water_mm: number | null;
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

type Soil = {
  id: string;
  sample_date: string;
  ph: number | null;
  nitrogen: number | null;
  phosphorus: number | null;
  potassium: number | null;
  organic: number | null;
  pdf_path: string | null;
};

type Sibling = { id: string; name: string; area: number };

type Props = {
  fieldId: string;
  name: string;
  areaDka: number | null;
  season?: string;
  siblings?: Sibling[];
  onClose: () => void;
  onSaved?: () => void;
};


function FilePick({ name, accept, multiple, label, hint }: { name: string; accept: string; multiple?: boolean; label: string; hint: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  function choose(event: FormEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    setNames(files.map((file) => file.name));
    setPreviews(files.filter((file) => file.type.startsWith("image/")).map((file) => URL.createObjectURL(file)));
    event.currentTarget.blur();
  }

  return (
    <div className="space-y-2">
      <button className="rounded border border-black/10 px-2 py-1 text-xs" type="button" onClick={() => input.current?.click()}>{label}</button>
      <span className="ml-2 text-xs text-black/50">{names.length > 0 ? names.join(", ") : hint}</span>
      <input ref={input} className="hidden" name={name} type="file" accept={accept} multiple={multiple} onChange={choose} />
      {previews.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {previews.map((src) => <img key={src} className="h-16 w-16 rounded object-cover" src={src} alt="" />)}
        </div>
      ) : null}
    </div>
  );
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function bgDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return day && month && year ? `${day}.${month}.${year}` : value;
}

function numOrNull(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = Number(text.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function intOrNull(value: FormDataEntryValue | null) {
  const parsed = numOrNull(value);
  return parsed == null ? null : Math.round(parsed);
}

function addDays(date: string, days: number) {
  const next = new Date(`${date.slice(0, 10)}T00:00:00`);
  next.setDate(next.getDate() + days);
  return next.toISOString().slice(0, 10);
}

export function FieldHistoryPanel({ fieldId, name, areaDka, season, siblings = [], onClose, onSaved }: Props) {
  type StockItem = { id: string; name: string; kind: string; unit: string; quantity: number };
  const [stock, setStock] = useState<StockItem[]>([]);
  const [stockId, setStockId] = useState("");
  const [plans, setPlans] = useState<PlanProgress[]>([]);
  const [planPick, setPlanPick] = useState("");
  const [copies, setCopies] = useState<string[]>([]);
  const [copyPick, setCopyPick] = useState("");
  const [copyQuery, setCopyQuery] = useState("");
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [soils, setSoils] = useState<Soil[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<Record<string, string>>({});
  const [clientId, setClientId] = useState("");
  const [crop, setCrop] = useState("");
  const [cropSeason, setCropSeason] = useState("");
  const [previousCrop, setPreviousCrop] = useState("");
  const [variety, setVariety] = useState("");
  const [sowingDate, setSowingDate] = useState("");
  const [localName, setLocalName] = useState("");
  const [color, setColor] = useState("#c4a35a");
  const [tab, setTab] = useState<"work" | "visit" | "field">("work");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState("");
  const [gallery, setGallery] = useState<string[]>([]);
  const [photoAt, setPhotoAt] = useState(0);

  async function load() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    if (!fieldId) return;
    const key = historyKey(fieldId, season || "");
    const { data, error: loadError } = await supabase.rpc("field_history", { p_field_id: fieldId, p_season: season || null });
    const fresh = !loadError && data;
    const history = (fresh ? data : readCache<typeof data>(key)) as {
      treatments: Treatment[];
      visits: Visit[];
      soils: Soil[];
      crop: string | null;
      crop_season: string | null;
      previous_crop: string | null;
      variety: string | null;
      sowing_date: string | null;
      local_name: string | null;
      color: string | null;
      client_id: string;
    } | null;
    if (!history) {
      setError(loadError?.message ?? "Няма връзка");
      return;
    }
    if (fresh) saveCache(key, history);
    setTreatments(history.treatments ?? []);
    if (history.client_id) {
      const stockRes = await supabase.rpc("list_stock", { p_client_id: history.client_id });
      if (!stockRes.error) setStock((stockRes.data ?? []) as StockItem[]);
    }
    setVisits(history.visits ?? []);
    setSoils(history.soils ?? []);
    setCrop(history.crop ?? "");
    setCropSeason(season || history.crop_season || "");
    setPreviousCrop(history.previous_crop ?? "");
    setVariety(history.variety ?? "");
    setSowingDate(history.sowing_date ?? "");
    setLocalName(history.local_name ?? "");
    setColor(history.color || "#c4a35a");
    setClientId(history.client_id ?? "");
    const paths = (history.visits ?? []).flatMap((visit) => visit.photos ?? []);
    const freshPhotos: Record<string, string> = {};
    if (fresh && paths.length > 0) {
      const signed = await supabase.storage.from("visit-photos").createSignedUrls(paths, 3600);
      signed.data?.forEach((item) => {
        if (item.path && item.signedUrl) freshPhotos[item.path] = item.signedUrl;
      });
      void keepSigned("visit-photos", signed.data ?? []);
    }
    setPhotos(await urlsFor("visit-photos", paths, freshPhotos));
    const pdfs = (history.soils ?? []).map((item) => item.pdf_path).filter(Boolean) as string[];
    const freshDocs: Record<string, string> = {};
    if (fresh && pdfs.length > 0) {
      const signed = await supabase.storage.from("soil-docs").createSignedUrls(pdfs, 3600);
      signed.data?.forEach((item) => {
        if (item.path && item.signedUrl) freshDocs[item.path] = item.signedUrl;
      });
      void keepSigned("soil-docs", signed.data ?? []);
    }
    setDocs(await urlsFor("soil-docs", pdfs, freshDocs));
    setError(fresh ? "" : "Офлайн. Показвам запазените записи.");
  }

  useEffect(() => {
    setCopies([]);
    setCopyPick("");
    setCopyQuery("");
    void load();
  }, [fieldId, season]);

  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener("agrosmart-synced", refresh);
    return () => window.removeEventListener("agrosmart-synced", refresh);
  }, [fieldId, season]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !clientId) return;
    void supabase.rpc("list_plans", { p_client_id: clientId, p_season: season || null }).then(({ data }) => {
      setPlans((data ?? []) as PlanProgress[]);
    });
  }, [clientId, season]);

  async function addFieldToPlan(planId: string) {
    if (!planId) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setPlanPick("");
    const { data, error: saveError } = await supabase.rpc("add_plan_block", { p_plan_id: planId, p_field_id: fieldId });
    if (saveError) { setError(saveError.message); return; }
    setError("");
    setDone(data ? "Нивата е добавена в плана." : "Нивата вече е в този план.");
    const { data: fresh } = await supabase.rpc("list_plans", { p_client_id: clientId, p_season: season || null });
    if (fresh) setPlans(fresh as PlanProgress[]);
    onSaved?.();
  }

  function storageName(file: File) {
    const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
    return `${crypto.randomUUID()}${ext && ext.length <= 5 ? `.${ext}` : ""}`;
  }

  function networkDown(message = "") {
    return !online() || /fetch|network|offline/i.test(message);
  }

  function remember(kind: "treatments" | "visits", item: Treatment | Visit) {
    if (kind === "treatments") setTreatments((current) => [item as Treatment, ...current]);
    else setVisits((current) => [item as Visit, ...current]);
    const key = historyKey(fieldId, season || "");
    const cached = readCache<Record<string, unknown>>(key) ?? { client_id: clientId };
    const list = Array.isArray(cached[kind]) ? cached[kind] as { id: string }[] : [];
    saveCache(key, { ...cached, [kind]: [item, ...list] });
  }

  function replaceCached(kind: "treatments" | "visits", item: Treatment | Visit) {
    if (kind === "treatments") setTreatments((current) => current.map((row) => row.id === item.id ? item as Treatment : row));
    else setVisits((current) => current.map((row) => row.id === item.id ? item as Visit : row));
    const key = historyKey(fieldId, season || "");
    const cached = readCache<Record<string, unknown>>(key) ?? {};
    const list = Array.isArray(cached[kind]) ? cached[kind] as { id: string }[] : [];
    saveCache(key, { ...cached, [kind]: list.map((row) => row.id === item.id ? item : row) });
  }

  function forgetCached(kind: "treatments" | "visits", id: string) {
    dropQueued(id);
    if (kind === "treatments") setTreatments((current) => current.filter((row) => row.id !== id));
    else setVisits((current) => current.filter((row) => row.id !== id));
    const key = historyKey(fieldId, season || "");
    const cached = readCache<Record<string, unknown>>(key) ?? {};
    const list = Array.isArray(cached[kind]) ? cached[kind] as { id: string }[] : [];
    saveCache(key, { ...cached, [kind]: list.filter((row) => row.id !== id) });
  }

  async function uploadFiles(files: FileList | null, bucket: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !files || !clientId) return [];
    const paths: string[] = [];
    for (const file of Array.from(files)) {
      const path = `${clientId}/${fieldId}/${storageName(file)}`;
      const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file);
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

  async function saveColor(next: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setColor(next);
    const { error: saveError } = await supabase.rpc("set_field_color", {
      p_field_id: fieldId,
      p_color: next,
    });
    if (saveError) { setError(saveError.message); return; }
    setDone("Цветът е записан.");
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
      p_season: season || cropSeason,
      p_previous_crop: previousCrop,
      p_variety: variety,
      p_sowing_date: sowingDate || null,
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setDone("Културата е записана.");
    onSaved?.();
  }

  function treatmentPayload(values: FormData) {
    return {
      p_season: String(values.get("season") ?? ""),
      p_operation_type: String(values.get("operation") ?? ""),
      p_product: String(values.get("product") ?? ""),
      p_norm: String(values.get("norm") ?? ""),
      p_treatment_date: String(values.get("date") ?? today()),
      p_notes: String(values.get("notes") ?? ""),
      p_bbch: String(values.get("bbch") ?? ""),
      p_area_dka: numOrNull(values.get("area")),
      p_wind: String(values.get("wind") ?? ""),
      p_temp_c: String(values.get("temp") ?? ""),
      p_humidity: String(values.get("humidity") ?? ""),
      p_yield_kg: numOrNull(values.get("yield")),
      p_phi_days: intOrNull(values.get("phi")),
      p_water_mm: numOrNull(values.get("water")),
    };
  }

  async function addTreatment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    setError("");
    const formData = new FormData(form);
    const chosen = String(formData.get("stock") ?? stockId);
    const dose = Number(formData.get("dose") ?? 0);
    if (chosen) {
      if (!online()) { setBusy(false); setError("Складът иска връзка. Заприходеното се изписва само онлайн."); return; }
      const item = stock.find((row) => row.id === chosen);
      if (!item) { setBusy(false); setError("Избери препарат от склада."); return; }
      if (!dose || dose <= 0) { setBusy(false); setError(`Дозата е число в ${item.unit} на дка.`); return; }
      const fields = [
        { id: fieldId, area: numOrNull(formData.get("area")) ?? areaDka },
        ...copies.filter((id) => id && id !== fieldId).map((id) => ({ id, area: siblings.find((row) => row.id === id)?.area ?? null })),
      ];
      const { data: count, error: saveError } = await supabase.rpc("add_treatments_from_stock", {
        p_fields: fields,
        p_stock_item_id: chosen,
        p_dose: dose,
        p_season: String(formData.get("season") ?? ""),
        p_operation_type: String(formData.get("operation") ?? ""),
        p_treatment_date: String(formData.get("date") ?? today()),
        p_notes: String(formData.get("notes") ?? ""),
        p_bbch: String(formData.get("bbch") ?? ""),
        p_wind: String(formData.get("wind") ?? ""),
        p_temp_c: String(formData.get("temp") ?? ""),
        p_humidity: String(formData.get("humidity") ?? ""),
        p_yield_kg: numOrNull(formData.get("yield")),
        p_phi_days: intOrNull(formData.get("phi")),
        p_water_mm: numOrNull(formData.get("water")),
      });
      setBusy(false);
      if (saveError) { setError(saveError.message); return; }
      form.reset();
      setStockId("");
      setCopies([]);
      setCopyPick("");
      setDone(Number(count) > 1 ? `Записано на ${count} ниви и изписано от склада.` : "Записано и изписано от склада.");
      await load();
      onSaved?.();
      return;
    }
    const extra = copies.filter((id) => id && id !== fieldId);
    if (extra.length > 0 && !online()) {
      setBusy(false);
      setError("Копирането към други ниви иска връзка.");
      return;
    }
    if (extra.length > 0) {
      const targets = [fieldId, ...extra];
      for (const id of targets) {
        const area = id === fieldId ? numOrNull(formData.get("area")) : siblings.find((row) => row.id === id)?.area ?? null;
        const { error: saveError } = await supabase.rpc("add_treatment", { ...treatmentPayload(formData), p_field_id: id, p_area_dka: area });
        if (saveError) { setBusy(false); setError(saveError.message); return; }
      }
      form.reset();
      setCopies([]);
      setCopyPick("");
      setBusy(false);
      setDone(`Записано на ${targets.length} ниви.`);
      await load();
      onSaved?.();
      return;
    }
    const payload = { p_field_id: fieldId, ...treatmentPayload(formData) };
    const pending = (): Treatment => ({
      id: `local-${crypto.randomUUID()}`,
      season: payload.p_season,
      operation_type: payload.p_operation_type,
      product: payload.p_product || null,
      norm: payload.p_norm || null,
      treatment_date: payload.p_treatment_date,
      notes: payload.p_notes || null,
      bbch: payload.p_bbch || null,
      area_dka: payload.p_area_dka,
      wind: payload.p_wind || null,
      temp_c: payload.p_temp_c || null,
      humidity: payload.p_humidity || null,
      yield_kg: payload.p_yield_kg,
      phi_days: payload.p_phi_days,
      water_mm: payload.p_water_mm,
      who: "чака връзка",
    });
    if (!online()) {
      const item = pending();
      queueJob({ fn: "add_treatment", args: payload, localId: item.id });
      remember("treatments", item);
      form.reset();
      setBusy(false);
      setDone("Записано на телефона. Ще тръгне щом има мрежа.");
      return;
    }
    const { error: saveError } = await supabase.rpc("add_treatment", payload);
    setBusy(false);
    if (saveError && networkDown(saveError.message)) {
      const item = pending();
      queueJob({ fn: "add_treatment", args: payload, localId: item.id });
      remember("treatments", item);
      form.reset();
      setDone("Записано на телефона. Ще тръгне щом има мрежа.");
      return;
    }
    if (saveError) { setError(saveError.message); return; }
    form.reset();
    setDone("Записано.");
    await load();
    onSaved?.();
  }

  async function saveTreatment(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const payload = { p_field_id: fieldId, ...treatmentPayload(new FormData(event.currentTarget)) };
    if (id.startsWith("local-")) {
      updateQueued(id, payload);
      replaceCached("treatments", {
        id,
        season: payload.p_season,
        operation_type: payload.p_operation_type,
        product: payload.p_product || null,
        norm: payload.p_norm || null,
        treatment_date: payload.p_treatment_date,
        notes: payload.p_notes || null,
        bbch: payload.p_bbch || null,
        area_dka: payload.p_area_dka,
        wind: payload.p_wind || null,
        temp_c: payload.p_temp_c || null,
        humidity: payload.p_humidity || null,
        yield_kg: payload.p_yield_kg,
        phi_days: payload.p_phi_days,
        water_mm: payload.p_water_mm,
        who: "чака връзка",
      });
      setEditing("");
      setDone("Поправката чака връзка.");
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    const { error: saveError } = await supabase.rpc("update_treatment", { p_id: id, ...treatmentPayload(new FormData(event.currentTarget)) });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setEditing("");
    setDone("Поправено.");
    await load();
  }

  async function removeTreatment(id: string) {
    if (!confirm("Да изтрия тази обработка?")) return;
    if (id.startsWith("local-")) {
      forgetCached("treatments", id);
      setDone("Махната е, преди да тръгне.");
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("delete_treatment_stock", { p_id: id });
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
    const fileList = form.querySelector<HTMLInputElement>("input[name=photos]")?.files ?? null;
    const payload = {
      p_field_id: fieldId,
      p_visit_date: String(values.get("date") ?? today()),
      p_observation: String(values.get("observation") ?? ""),
      p_recommendation: String(values.get("recommendation") ?? ""),
      p_photos: [] as string[],
      p_season: season || cropSeason,
    };
    setBusy(true);
    setError("");
    if (!online()) {
      if (fileList && fileList.length > 0 && !clientId) {
        setBusy(false);
        setError("Снимка без мрежа става, след като нивата е отворена веднъж с интернет.");
        return;
      }
      const files: OfflineFile[] = [];
      for (const file of Array.from(fileList ?? [])) {
        const path = `${clientId}/${fieldId}/${storageName(file)}`;
        await saveBlob(`visit-photos:${path}`, file);
        files.push({ bucket: "visit-photos", blobKey: `visit-photos:${path}`, path });
        setPhotos((current) => ({ ...current, [path]: URL.createObjectURL(file) }));
      }
      const localId = `local-${crypto.randomUUID()}`;
      queueJob({ fn: "add_visit", args: payload, files, localId });
      remember("visits", {
        id: localId,
        visit_date: payload.p_visit_date,
        observation: payload.p_observation || null,
        recommendation: payload.p_recommendation || null,
        photos: files.map((file) => file.path),
        who: "чака връзка",
      });
      form.reset();
      setBusy(false);
      setDone("Записано на телефона. Ще тръгне щом има мрежа.");
      return;
    }
    try {
      const uploaded = await uploadFiles(fileList, "visit-photos");
      const { error: saveError } = await supabase.rpc("add_visit", { ...payload, p_photos: uploaded });
      setBusy(false);
      if (saveError && networkDown(saveError.message)) {
        const localId = `local-${crypto.randomUUID()}`;
        queueJob({ fn: "add_visit", args: { ...payload, p_photos: uploaded }, localId });
        remember("visits", {
          id: localId,
          visit_date: payload.p_visit_date,
          observation: payload.p_observation || null,
          recommendation: payload.p_recommendation || null,
          photos: uploaded,
          who: "чака връзка",
        });
        form.reset();
        setDone("Записано на телефона. Ще тръгне щом има мрежа.");
        return;
      }
      if (saveError) { setError(saveError.message); return; }
      form.reset();
      setDone("Записано.");
      await load();
      onSaved?.();
    } catch (caught) {
      setBusy(false);
      if (networkDown(caught instanceof Error ? caught.message : "")) {
        const localId = `local-${crypto.randomUUID()}`;
        queueJob({ fn: "add_visit", args: payload, localId });
        remember("visits", {
          id: localId,
          visit_date: payload.p_visit_date,
          observation: payload.p_observation || null,
          recommendation: payload.p_recommendation || null,
          photos: [],
          who: "чака връзка",
        });
        form.reset();
        setDone("Текстът е записан на телефона. Снимката не мина без мрежа.");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Снимката не мина.");
    }
  }

  async function saveVisit(event: FormEvent<HTMLFormElement>, visit: Visit) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    if (visit.id.startsWith("local-")) {
      const files: OfflineFile[] = [];
      const fileList = form.querySelector<HTMLInputElement>("input[name=photos]")?.files ?? null;
      if (fileList && fileList.length > 0 && !clientId) {
        setError("Снимка без мрежа става, след като нивата е отворена веднъж с интернет.");
        return;
      }
      for (const file of Array.from(fileList ?? [])) {
        const path = `${clientId}/${fieldId}/${storageName(file)}`;
        await saveBlob(`visit-photos:${path}`, file);
        files.push({ bucket: "visit-photos", blobKey: `visit-photos:${path}`, path });
        setPhotos((current) => ({ ...current, [path]: URL.createObjectURL(file) }));
      }
      const next: Visit = {
        ...visit,
        visit_date: String(values.get("date") ?? visit.visit_date),
        observation: String(values.get("observation") ?? "") || null,
        recommendation: String(values.get("recommendation") ?? "") || null,
        photos: [...(visit.photos ?? []), ...files.map((file) => file.path)],
        who: "чака връзка",
      };
      updateQueued(visit.id, {
        p_field_id: fieldId,
        p_visit_date: next.visit_date,
        p_observation: next.observation ?? "",
        p_recommendation: next.recommendation ?? "",
        p_photos: [],
        p_season: season || cropSeason,
      }, files);
      replaceCached("visits", next);
      setEditing("");
      setDone("Поправката чака връзка.");
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    try {
      const uploaded = await uploadFiles(form.querySelector<HTMLInputElement>("input[name=photos]")?.files ?? null, "visit-photos");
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
    if (id.startsWith("local-")) {
      forgetCached("visits", id);
      setDone("Махната е, преди да тръгне.");
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("delete_visit", { p_id: id });
    if (saveError) { setError(saveError.message); return; }
    await load();
    onSaved?.();
  }

  async function addSoil(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const uploaded = await uploadFiles(form.querySelector<HTMLInputElement>("input[name=pdf]")?.files ?? null, "soil-docs");
      const { error: saveError } = await supabase.rpc("add_soil", {
        p_field_id: fieldId,
        p_sample_date: String(values.get("date") ?? today()),
        p_ph: numOrNull(values.get("ph")),
        p_nitrogen: numOrNull(values.get("n")),
        p_phosphorus: numOrNull(values.get("p")),
        p_potassium: numOrNull(values.get("k")),
        p_organic: numOrNull(values.get("organic")),
        p_pdf_path: uploaded[0] ?? "",
      });
      setBusy(false);
      if (saveError) { setError(saveError.message); return; }
      form.reset();
      setDone("Анализът е записан.");
      await load();
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : "PDF-ът не мина.");
    }
  }

  async function removeSoil(id: string) {
    if (!confirm("Да изтрия този анализ?")) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("delete_soil", { p_id: id });
    if (saveError) { setError(saveError.message); return; }
    await load();
  }

  function treatmentForm(item?: Treatment) {
    const more = Boolean(item?.bbch || item?.wind || item?.temp_c || item?.humidity || item?.yield_kg || item?.phi_days || item?.water_mm);
    return (
      <>
        <OperationPick value={item?.operation_type} />
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-w-0 flex-col gap-1 text-xs text-black/60">
            Обработени дка
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base text-black" name="area" type="number" min="0" step="0.01" placeholder="дка" defaultValue={item?.area_dka ?? areaDka ?? ""} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-black/60">
            Дата
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base text-black" name="date" type="date" defaultValue={item?.treatment_date ?? today()} required />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {item ? (
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="product" placeholder="Препарат/Тор/Семе" defaultValue={item.product ?? ""} />
          ) : (
            <StockPick stock={stock} value={stockId} onChange={setStockId} />
          )}
          {item ? (
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="norm" placeholder="Доза" defaultValue={item.norm ?? ""} />
          ) : (
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="dose" type="number" min="0" step="0.001" placeholder={stock.find((row) => row.id === stockId) ? `Доза ${stock.find((row) => row.id === stockId)?.unit}/дка` : "Доза на дка"} />
          )}
        </div>
        {!item && stock.length === 0 ? <p className="text-xs text-black/50">Складът е празен. Първо заприходи покупката от меню Склад.</p> : null}
        <input className="w-full rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="notes" placeholder="Бележка" defaultValue={item?.notes ?? ""} />
        <details className="rounded border border-black/10 px-2" {...(more ? { open: true } : {})}>
          <summary className="cursor-pointer py-2 text-sm">Още — фаза, време, добив</summary>
          <div className="grid grid-cols-2 gap-2 pb-2">
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="bbch" placeholder="Фаза BBCH" defaultValue={item?.bbch ?? ""} />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="season" placeholder="Сезон" defaultValue={item?.season ?? cropSeason} />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="yield" placeholder="Добив кг/дка" defaultValue={item?.yield_kg ?? ""} />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="phi" placeholder="Карантина дни" defaultValue={item?.phi_days ?? ""} />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="water" placeholder="Поливане мм" defaultValue={item?.water_mm ?? ""} />
          </div>
          <div className="grid grid-cols-3 gap-2 pb-2">
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="wind" placeholder="Вятър" defaultValue={item?.wind ?? ""} />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="temp" placeholder="°C" defaultValue={item?.temp_c ?? ""} />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="humidity" placeholder="Влажност %" defaultValue={item?.humidity ?? ""} />
          </div>
        </details>
        {!item && siblings.some((row) => row.id !== fieldId) ? (
          <details className="rounded border border-black/10 px-2">
            <summary className="cursor-pointer py-2 text-sm">Същото на други ниви</summary>
            <div className="space-y-2 pb-2">
              <p className="text-xs text-black/60">На тях се пише цялата им площ.</p>
              <input className="w-full rounded border border-black/10 px-2 py-2 text-sm" placeholder="Търси нива" value={copyQuery} onChange={(event) => setCopyQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
              <div className="flex gap-2">
                <select className="min-w-0 flex-1 rounded border border-black/10 px-2 py-2 text-sm" value={copyPick} onChange={(event) => setCopyPick(event.target.value)}>
                  <option value="">Добави нива</option>
                  {siblings.filter((row) => row.id !== fieldId && !copies.includes(row.id) && (!copyQuery.trim() || row.name.toLowerCase().includes(copyQuery.trim().toLowerCase()))).map((row) => (
                    <option key={row.id} value={row.id}>{row.name} · {row.area} дка</option>
                  ))}
                </select>
                <button className="px-3 py-2 text-sm" type="button" onClick={() => { if (!copyPick || copies.includes(copyPick)) return; setCopies((ids) => [...ids, copyPick]); setCopyPick(""); }} disabled={!copyPick}>Добави</button>
              </div>
              {copies.length > 0 ? (
                <ul className="divide-y divide-black/5 text-sm">
                  {copies.map((id) => {
                    const row = siblings.find((item) => item.id === id);
                    return (
                      <li key={id} className="flex items-center justify-between py-1">
                        <span>{row ? `${row.name} · ${row.area} дка` : "Нива"}</span>
                        <button className="px-2 py-1 text-xs text-red-700" type="button" onClick={() => setCopies((ids) => ids.filter((item) => item !== id))}>Махни</button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </details>
        ) : null}
      </>
    );
  }

  function treatmentLine(item: Treatment) {
    const weather = [item.wind ? `вятър ${item.wind}` : "", item.temp_c ? `${item.temp_c} °C` : "", item.humidity ? `${item.humidity}%` : ""].filter(Boolean).join(" · ");
    const harvest = item.phi_days ? `жътва след ${bgDate(addDays(item.treatment_date, item.phi_days))}` : "";
    return [
      item.product,
      item.norm,
      item.bbch ? `BBCH ${item.bbch}` : "",
      item.area_dka ? `${item.area_dka} дка` : "",
      item.water_mm ? `${item.water_mm} мм` : "",
      item.yield_kg ? `${item.yield_kg} кг/дка` : "",
      harvest,
      weather,
    ].filter(Boolean).join(" · ") || "Без препарат";
  }

  const harvestAfter = treatments
    .filter((item) => item.phi_days)
    .map((item) => addDays(item.treatment_date, Number(item.phi_days)))
    .sort()
    .at(-1);
  const harvestBlocked = harvestAfter ? harvestAfter >= today() : false;

  return (
    <aside className="flex h-auto flex-col overflow-hidden bg-white lg:h-full lg:max-h-full lg:rounded-lg lg:border lg:border-black/10">
      <div className="hidden items-start justify-between gap-3 border-b border-black/10 px-4 py-3 lg:flex">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg">{localName || name}</h2>
          {localName ? <p className="text-xs text-black/40">от файла: {name}</p> : null}
          <p className="text-sm text-black/60">{areaDka != null ? `${areaDka} дка` : "Без площ"}</p>
          {harvestAfter ? (
            <p className={harvestBlocked ? "text-sm text-red-700" : "text-sm text-[#234237]"}>
              {harvestBlocked ? `Жътва след ${bgDate(harvestAfter)}` : `Карантината е минала (${bgDate(harvestAfter)})`}
            </p>
          ) : null}
        </div>
        <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={onClose}>Затвори</button>
      </div>
      <div className="grid grid-cols-3 border-b border-black/10 text-sm">
        {([["work", "Обработка"], ["visit", "Визита"], ["field", "Нива"]] as const).map(([id, label]) => (
          <button key={id} className={`py-3 ${tab === id ? "bg-[#234237] text-white" : ""}`} type="button" onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <div className="flex-1 space-y-4 overflow-auto p-4">
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {done ? <p className="text-sm text-[#234237]">{done}</p> : null}
        {harvestAfter ? (
          <p className={`lg:hidden ${harvestBlocked ? "text-sm text-red-700" : "text-sm text-[#234237]"}`}>
            {harvestBlocked ? `Жътва след ${bgDate(harvestAfter)}` : `Карантината е минала (${bgDate(harvestAfter)})`}
          </p>
        ) : null}
        {tab === "work" ? (
        <>
        <details className="rounded border border-black/10 px-2">
          <summary className="cursor-pointer py-2 text-sm">Добави към план</summary>
          <label className="flex flex-col gap-1 pb-2 text-xs text-black/60">
            <select className="rounded border border-black/10 px-2 py-2 text-base text-black" value={planPick} onChange={(event) => void addFieldToPlan(event.target.value)}>
              <option value="">Избери план</option>
              {plans.map((plan) => {
                const kind = plan.operation_type.split(" · ").pop() || plan.operation_type;
                const title = plan.product ? `${kind} · ${plan.product}` : plan.operation_type;
                return <option key={plan.id} value={plan.id}>{title} · {plan.planned_dka} дка</option>;
              })}
            </select>
          </label>
          {plans.length === 0 ? <p className="pb-2 text-xs text-black/50">Няма план за тази година. Създай го от меню Планове.</p> : null}
        </details>
        <form className="space-y-2 rounded border border-black/10 p-3" onSubmit={addTreatment}>
          <h3 className="text-sm">Нова обработка</h3>
          {treatmentForm()}
          <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" type="submit" disabled={busy}>Запиши</button>
        </form>
        </>
        ) : null}
        {tab === "field" ? (
        <>
        <form className="flex gap-2" onSubmit={saveLocalName}>
          <input className="min-w-0 flex-1 rounded border border-black/10 px-2 py-2 text-base" placeholder="Твое име" value={localName} onChange={(event) => setLocalName(event.target.value)} />
          <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" disabled={busy}>Запиши</button>
        </form>
        <div className="flex flex-nowrap items-center gap-1">
          {COLORS.map((item) => (
            <button key={item} className="aspect-square min-w-0 flex-1 rounded border border-black/20" style={{ background: item, outline: color === item ? "2px solid #111" : "none" }} type="button" onClick={() => void saveColor(item)} />
          ))}
          <input className="h-8 w-8 shrink-0" type="color" value={color} onChange={(event) => void saveColor(event.target.value)} />
        </div>
        <form className="grid grid-cols-2 gap-2" onSubmit={saveCrop}>
          <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" placeholder="Култура" list="crops" value={crop} onChange={(e) => setCrop(e.target.value)} />
          <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" placeholder="Сезон" value={cropSeason} onChange={(e) => setCropSeason(e.target.value)} />
          <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" placeholder="Сорт / хибрид" value={variety} onChange={(e) => setVariety(e.target.value)} />
          <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" type="date" value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} />
          <input className="col-span-2 min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" placeholder="Предшественик" list="crops" value={previousCrop} onChange={(e) => setPreviousCrop(e.target.value)} />
          <datalist id="crops">{CROPS.map((name) => <option key={name} value={name} />)}</datalist>
          <button className="col-span-2 rounded bg-[#234237] px-3 py-1 text-sm text-white" disabled={busy}>Запиши културата</button>
        </form>
        </>) : null}
        {tab === "work" ? (
        <section>
          <h3 className="text-sm">Обработки</h3>
          {treatments.length === 0 ? <p className="mt-1 text-sm text-black/50">Няма.</p> : null}
          <ul className="mt-2 space-y-2">
            {treatments.map((item) => (
              <li key={item.id} className="rounded border border-black/5 px-3 py-2 text-sm">
                {editing === item.id ? (
                  <form className="space-y-2" onSubmit={(event) => void saveTreatment(event, item.id)}>
                    {treatmentForm(item)}
                    <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white">Запази</button>
                  </form>
                ) : (
                  <>
                    <div className="font-medium">{bgDate(item.treatment_date)} · {item.operation_type}</div>
                    <div className="text-black/70">{treatmentLine(item)}</div>
                    {item.notes ? <div className="mt-1">{item.notes}</div> : null}
                    <div className="mt-1 text-xs text-black/50">{item.who || "Без име"}</div>
                    <div className="mt-2 flex gap-2">
                      <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={() => setEditing(item.id)}>Промени</button>
                      <button className="rounded border border-red-200 px-3 py-2 text-sm text-red-700" type="button" onClick={() => void removeTreatment(item.id)}>Изтрий</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
        ) : null}
        {tab === "field" ? (
        <>
        <section>
          <h3 className="text-sm">Почвен анализ</h3>
          {soils.length === 0 ? <p className="mt-1 text-sm text-black/50">Няма.</p> : null}
          <ul className="mt-2 space-y-2">
            {soils.map((item) => (
              <li key={item.id} className="rounded border border-black/5 px-3 py-2 text-sm">
                <div className="font-medium">{bgDate(item.sample_date)}</div>
                <div className="text-black/70">
                  {[item.ph != null ? `pH ${item.ph}` : "", item.nitrogen != null ? `N ${item.nitrogen}` : "", item.phosphorus != null ? `P ${item.phosphorus}` : "", item.potassium != null ? `K ${item.potassium}` : "", item.organic != null ? `орг. ${item.organic}` : ""].filter(Boolean).join(" · ") || "Без числа"}
                </div>
                {item.pdf_path && docs[item.pdf_path] ? <a className="mt-1 block text-xs underline" href={docs[item.pdf_path]} target="_blank" rel="noreferrer">PDF</a> : null}
                <button className="mt-2 rounded border border-red-200 px-3 py-2 text-sm text-red-700" type="button" onClick={() => void removeSoil(item.id)}>Изтрий</button>
              </li>
            ))}
          </ul>
        </section>
        <form className="space-y-2 rounded border border-black/10 p-3" onSubmit={addSoil}>
          <h3 className="text-sm">Нов почвен анализ</h3>
          <input className="w-full rounded border border-black/10 px-2 py-2 text-base" name="date" type="date" defaultValue={today()} required />
          <div className="grid grid-cols-3 gap-2">
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="ph" placeholder="pH" />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="n" placeholder="N" />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="p" placeholder="P" />
            <input className="min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="k" placeholder="K" />
            <input className="col-span-2 min-w-0 rounded border border-black/10 px-2 py-2 text-base placeholder:text-sm" name="organic" placeholder="Органично" />
          </div>
          <FilePick name="pdf" accept="application/pdf" label="Качи PDF" hint="почвен анализ" />
          <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" type="submit" disabled={busy}>Запиши</button>
        </form>
        </>
        ) : null}
        {tab === "visit" ? (
        <>
        <form className="space-y-2 rounded border border-black/10 p-3" onSubmit={addVisit}>
          <h3 className="text-sm">Нова визита</h3>
          <input className="w-full rounded border border-black/10 px-2 py-2 text-base" name="date" type="date" defaultValue={today()} required />
          <textarea className="w-full rounded border border-black/10 px-2 py-2 text-base" name="observation" placeholder="Наблюдение" rows={2} />
          <textarea className="w-full rounded border border-black/10 px-2 py-2 text-base" name="recommendation" placeholder="Препоръка" rows={2} />
          <FilePick name="photos" accept="image/*" multiple label="Качи снимки" hint="снимки от огледа" />
          <button className="rounded bg-[#234237] px-3 py-2 text-sm text-white" type="submit" disabled={busy}>Запиши</button>
        </form>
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
                    <FilePick name="photos" accept="image/*" multiple label="Качи снимки" hint="снимки от огледа" />
                    <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white">Запази</button>
                  </form>
                ) : (
                  <>
                    <div className="font-medium">{bgDate(item.visit_date)}</div>
                    {item.observation ? <div className="mt-1">{item.observation}</div> : null}
                    {item.recommendation ? <div className="mt-1 text-black/70">Препоръка: {item.recommendation}</div> : null}
                    {(item.photos ?? []).length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(item.photos ?? []).map((path) => photos[path] ? (
                          <button key={path} className="overflow-hidden rounded" type="button" onClick={() => {
                            const urls = visits.flatMap((visit) => (visit.photos ?? []).map((itemPath) => photos[itemPath]).filter(Boolean));
                            setGallery(urls);
                            setPhotoAt(Math.max(0, urls.indexOf(photos[path])));
                          }}>
                            <img className="h-28 w-28 object-cover" src={photos[path]} alt="Снимка от огледа" />
                          </button>
                        ) : null)}
                      </div>
                    ) : null}
                    <div className="mt-1 text-xs text-black/50">{item.who || "Без име"}</div>
                    <div className="mt-2 flex gap-2">
                      <button className="rounded border border-black/10 px-3 py-2 text-sm" type="button" onClick={() => setEditing(item.id)}>Промени</button>
                      <button className="rounded border border-red-200 px-3 py-2 text-sm text-red-700" type="button" onClick={() => void removeVisit(item.id)}>Изтрий</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
        </>
        ) : null}
      </div>
      {gallery.length > 0 ? (
        <div
          className="fixed inset-0 z-[800] flex flex-col bg-black/90"
          onClick={(event) => { if (Number(event.currentTarget.dataset.moved ?? 0) < 30) setGallery([]); }}
          onTouchStart={(event) => { event.currentTarget.dataset.x = String(event.touches[0]?.clientX ?? 0); event.currentTarget.dataset.moved = "0"; }}
          onTouchEnd={(event) => {
            const start = Number(event.currentTarget.dataset.x ?? 0);
            const dx = (event.changedTouches[0]?.clientX ?? start) - start;
            event.currentTarget.dataset.moved = String(Math.abs(dx));
            if (dx > 40) setPhotoAt((index) => Math.max(0, index - 1));
            else if (dx < -40) setPhotoAt((index) => Math.min(gallery.length - 1, index + 1));
          }}
        >
          <div className="flex items-center justify-between p-3">
            <button className="rounded bg-white px-3 py-2 text-sm" type="button" onClick={(event) => { event.stopPropagation(); setPhotoAt((index) => Math.max(0, index - 1)); }}>Назад</button>
            <span className="text-sm text-white">{photoAt + 1} / {gallery.length}</span>
            <button className="rounded bg-white px-3 py-2 text-sm" type="button" onClick={() => setGallery([])}>Затвори</button>
            <button className="rounded bg-white px-3 py-2 text-sm" type="button" onClick={(event) => { event.stopPropagation(); setPhotoAt((index) => Math.min(gallery.length - 1, index + 1)); }}>Напред</button>
          </div>
          <img className="mx-auto max-h-[80vh] max-w-full object-contain" src={gallery[photoAt]} alt="Снимка от огледа" onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}
    </aside>
  );
}
