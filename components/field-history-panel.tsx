"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { historyKey, keepSigned, urlsFor } from "@/lib/field-cache";
import { dropQueued, online, queueJob, readCache, saveBlob, saveCache, updateQueued, type OfflineFile } from "@/lib/offline";
import { StockPick } from "@/components/warehouse-panel";
import type { PlanProgress } from "@/components/plan-bar";
import { ClipboardList, Droplets, Eye, FlaskConical, Leaf, Plus, Sprout, SprayCan, Tractor, Wheat, X, type LucideIcon } from "lucide-react";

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

function OperationPick({ value, onChange }: { value?: string; onChange?: (operation: string) => void }) {
  const start = splitOperation(value);
  const [group, setGroup] = useState(value ? start.group : "");
  const [item, setItem] = useState(value ? start.item : "");
  const current = MENU.find((entry) => entry.name === group);

  function emit(nextGroup: string, nextItem: string) {
    onChange?.(nextGroup && nextItem ? `${nextGroup} · ${nextItem}` : "");
  }

  function chooseGroup(next: string) {
    const found = MENU.find((entry) => entry.name === next);
    if (!found) return;
    setGroup(found.name);
    setItem(found.items[0]);
    emit(found.name, found.items[0]);
  }

  function chooseItem(next: string) {
    setItem(next);
    emit(group, next);
  }

  return (
    <div className="space-y-2">
      <select className="mx-input" value={group} onChange={(event) => chooseGroup(event.target.value)}>
        <option value="">Въведи обработка</option>
        {MENU.map((entry, index) => <option key={entry.name} value={entry.name}>{index + 1}. {entry.name}</option>)}
      </select>
      {current ? (
        <select className="mx-input" value={item} onChange={(event) => chooseItem(event.target.value)}>
          {current.items.map((name) => <option key={name}>{name}</option>)}
        </select>
      ) : null}
      <input type="hidden" name="operation" value={group && item ? `${group} · ${item}` : ""} />
    </div>
  );
}


function ColorDot({ color, onChange }: { color: string; onChange: (next: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button
        className="h-7 w-7 rounded-full border border-black/20"
        style={{ background: color }}
        type="button"
        title="Цвят на нивата"
        onClick={() => setOpen((value) => !value)}
      />
      {open ? (
        <div className="absolute right-0 top-9 z-20 flex gap-1 rounded border border-black/10 bg-white p-1 shadow">
          {COLORS.map((item) => (
            <button
              key={item}
              className="h-5 w-5 rounded-full border border-black/20"
              style={{ background: item, outline: color === item ? "2px solid #111" : "none" }}
              type="button"
              onClick={() => { onChange(item); setOpen(false); }}
            />
          ))}
        </div>
      ) : null}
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
  onOpenHistory?: () => void;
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
      <button className="mx-btn px-2 py-1 text-xs" type="button" onClick={() => input.current?.click()}>{label}</button>
      <span className="ml-2 text-xs mx-muted">{names.length > 0 ? names.join(", ") : hint}</span>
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

const TABS = [
  { id: "overview", label: "Преглед" },
  { id: "history", label: "История" },
] as const;

type TimelineEntry = { key: string; date: string; treatment?: Treatment; visit?: Visit; soil?: Soil };

function operationIcon(operation: string): LucideIcon {
  if (operation.includes("Сеитба")) return Sprout;
  if (operation.startsWith("Почвообработка")) return Tractor;
  if (operation.startsWith("Торене")) return Leaf;
  if (operation.startsWith("Пръскане")) return SprayCan;
  if (/Жътва|Косене|Балиране/.test(operation)) return Wheat;
  if (operation.includes("Поливане")) return Droplets;
  return ClipboardList;
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 bg-[var(--mx-card)] px-3 py-2.5">
      <dt className="text-xs font-medium text-[var(--mx-muted)]">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums tracking-tight">{value}</dd>
      {hint ? <dd className="mt-0.5 truncate text-xs text-[var(--mx-muted)]">{hint}</dd> : null}
    </div>
  );
}

function TimelineDot({ icon: Icon, accent = false }: { icon: LucideIcon; accent?: boolean }) {
  return (
    <span aria-hidden className={`absolute left-0 top-3 grid h-7 w-7 place-items-center rounded-full border ${accent ? "border-transparent bg-[var(--mx-accent)] text-[var(--mx-accent-ink)]" : "border-[var(--mx-line)] bg-[var(--mx-card)] text-[var(--mx-muted)]"}`}>
      <Icon className="h-3.5 w-3.5" />
    </span>
  );
}

function EntryFooter({ who, onEdit, onDelete }: { who: string | null; onEdit?: () => void; onDelete: () => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs mx-muted">{who || "Без име"}</span>
      <div className="flex gap-1.5">
        {onEdit ? <button className="mx-tool" type="button" onClick={onEdit}>Промени</button> : null}
        <button className="mx-tool mx-tool-danger" type="button" onClick={onDelete}>Изтрий</button>
      </div>
    </div>
  );
}

export function FieldHistoryPanel({ fieldId, name, areaDka, season, siblings = [], onClose, onSaved, onOpenHistory }: Props) {
  type StockItem = { id: string; name: string; kind: string; unit: string; quantity: number };
  const [stock, setStock] = useState<StockItem[]>([]);
  const [stockId, setStockId] = useState("");
  const [plans, setPlans] = useState<PlanProgress[]>([]);
  const [planPick, setPlanPick] = useState("");
  const [copies, setCopies] = useState<string[]>([]);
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
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("overview");
  const [formOp, setFormOp] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [composer, setComposer] = useState<"operation" | "visit" | null>(null);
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

  async function saveLocalName() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("set_field_name", {
      p_field_id: fieldId,
      p_local_name: localName,
    });
    if (saveError) { setError(saveError.message); return; }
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
    onSaved?.();
  }

  async function saveParcelMeta() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { error: saveError } = await supabase.rpc("set_field_crop", {
      p_field_id: fieldId,
      p_crop: crop,
      p_season: season || cropSeason,
      p_previous_crop: previousCrop,
      p_variety: variety,
      p_sowing_date: sowingDate || null,
    });
    if (saveError) { setError(saveError.message); return; }
    onSaved?.();
  }

  function commitMeta(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.currentTarget.blur();
  }

  function treatmentPayload(values: FormData) {
    const operation = String(values.get("operation") ?? "");
    const dose = numOrNull(values.get("dose"));
    const harvest = operation.includes("Жътва");
    const irrigation = operation.includes("Поливане");
    return {
      p_season: season || cropSeason || String(values.get("season") ?? ""),
      p_operation_type: operation,
      p_product: String(values.get("product") ?? ""),
      p_norm: harvest || irrigation ? "" : String(values.get("norm") ?? values.get("dose") ?? ""),
      p_treatment_date: String(values.get("date") ?? today()),
      p_notes: "",
      p_bbch: "",
      p_area_dka: numOrNull(values.get("area")),
      p_wind: "",
      p_temp_c: "",
      p_humidity: "",
      p_yield_kg: harvest ? dose : null,
      p_phi_days: null,
      p_water_mm: irrigation ? dose : null,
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
      const operation = String(formData.get("operation") ?? "");
      const harvest = operation.includes("Жътва");
      const irrigation = operation.includes("Поливане");
      const { data: count, error: saveError } = await supabase.rpc("add_treatments_from_stock", {
        p_fields: fields,
        p_stock_item_id: chosen,
        p_dose: dose,
        p_season: season || cropSeason || String(formData.get("season") ?? ""),
        p_operation_type: operation,
        p_treatment_date: String(formData.get("date") ?? today()),
        p_notes: "",
        p_bbch: "",
        p_wind: "",
        p_temp_c: "",
        p_humidity: "",
        p_yield_kg: harvest ? dose : null,
        p_phi_days: null,
        p_water_mm: irrigation ? dose : null,
      });
      setBusy(false);
      if (saveError) { setError(saveError.message); return; }
      form.reset();
      setStockId("");
      setFormOp("");
      setFormKey((key) => key + 1);
      setCopies([]);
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
      setFormOp("");
      setFormKey((key) => key + 1);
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
      setFormOp("");
      setFormKey((key) => key + 1);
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
      setFormOp("");
      setFormKey((key) => key + 1);
      setDone("Записано на телефона. Ще тръгне щом има мрежа.");
      return;
    }
    if (saveError) { setError(saveError.message); return; }
    form.reset();
    setFormOp("");
    setFormKey((key) => key + 1);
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
    const operation = item?.operation_type || formOp;
    const harvest = operation.includes("Жътва");
    const irrigation = operation.includes("Поливане");
    const doseDefault = harvest ? item?.yield_kg : irrigation ? item?.water_mm : item?.norm;
    const doseHint = harvest ? "Добив кг/дка" : irrigation ? "Поливане мм" : (stock.find((row) => row.id === stockId) ? `Доза ${stock.find((row) => row.id === stockId)?.unit}/дка` : "Доза на дка");
    return (
      <>
        <OperationPick value={item?.operation_type} onChange={item ? undefined : setFormOp} />
        <div className="grid grid-cols-2 gap-2">
          <label className="mx-label min-w-0">
            Обработени дка
            <input className="mx-input" name="area" type="number" min="0" step="0.01" placeholder="дка" defaultValue={item?.area_dka ?? areaDka ?? ""} />
          </label>
          <label className="mx-label min-w-0">
            Дата
            <input className="mx-input" name="date" type="date" defaultValue={item?.treatment_date ?? today()} required />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {item ? (
            <input className="mx-input" name="product" placeholder="Препарат/Тор/Семе" defaultValue={item.product ?? ""} />
          ) : (
            <StockPick stock={stock} value={stockId} onChange={setStockId} compact />
          )}
          <input className="mx-input" name={item && !harvest && !irrigation ? "norm" : "dose"} type="number" min="0" step="0.001" placeholder={doseHint} defaultValue={doseDefault ?? ""} />
        </div>
        {!item && stock.length === 0 ? <p className="text-xs mx-muted">Складът е празен. Първо заприходи покупката от меню Склад.</p> : null}
        {!item && siblings.some((row) => row.id !== fieldId) ? (
          <details className="mx-disclosure">
            <summary>Същото на други ниви{copies.length > 0 ? ` · ${copies.length}` : ""}</summary>
            <div className="space-y-2 pb-3">
              <p className="text-xs mx-muted">На тях се пише цялата им площ. Пипаш реда, за да я добавиш или махнеш.</p>
              <input className="mx-input" placeholder="Търси нива" value={copyQuery} onChange={(event) => setCopyQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
              <ul className="max-h-40 divide-y divide-[var(--mx-line)] overflow-auto text-sm">
                {siblings
                  .filter((row) => row.id !== fieldId && (!copyQuery.trim() || row.name.toLowerCase().includes(copyQuery.trim().toLowerCase())))
                  .sort((left, right) => Number(copies.includes(right.id)) - Number(copies.includes(left.id)) || left.name.localeCompare(right.name, "bg"))
                  .map((row) => {
                    const on = copies.includes(row.id);
                    return (
                      <li key={row.id}>
                        <button className="flex w-full items-center justify-between gap-2 border-0 py-2 text-left" type="button" onClick={() => setCopies((ids) => on ? ids.filter((id) => id !== row.id) : [...ids, row.id])}>
                          <span className="min-w-0">{row.name} · {row.area} дка</span>
                          <span className={on ? "shrink-0 font-semibold text-[var(--mx-accent)]" : "shrink-0 mx-muted"}>{on ? "Добавена" : "Добави"}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
              {copyQuery.trim() && !siblings.some((row) => row.id !== fieldId && row.name.toLowerCase().includes(copyQuery.trim().toLowerCase())) ? <p className="text-xs mx-muted">Няма такава нива.</p> : null}
            </div>
          </details>
        ) : null}
      </>
    );
  }


  function treatmentLine(item: Treatment) {
    const harvest = item.operation_type.includes("Жътва");
    const irrigation = item.operation_type.includes("Поливане");
    const dose = harvest
      ? (item.yield_kg != null ? `${item.yield_kg} кг/дка` : "")
      : irrigation
        ? (item.water_mm != null ? `${item.water_mm} мм` : "")
        : (item.norm ?? "");
    return [
      item.product,
      dose,
      item.area_dka ? `${item.area_dka} дка` : "",
      !harvest && item.yield_kg != null ? `${item.yield_kg} кг/дка` : "",
      !irrigation && item.water_mm != null ? `${item.water_mm} мм` : "",
    ].filter(Boolean).join(" · ") || "Без препарат";
  }

  const harvestAfter = treatments
    .filter((item) => item.phi_days)
    .map((item) => addDays(item.treatment_date, Number(item.phi_days)))
    .sort()
    .at(-1);
  const harvestBlocked = harvestAfter ? harvestAfter >= today() : false;

  function openComposer(kind: "operation" | "visit") {
    setComposer(kind);
    setDone("");
    setError("");
  }

  const timeline = [
    ...treatments.map((item): TimelineEntry => ({ key: `treatment-${item.id}`, date: item.treatment_date, treatment: item })),
    ...visits.map((item): TimelineEntry => ({ key: `visit-${item.id}`, date: item.visit_date, visit: item })),
    ...soils.map((item): TimelineEntry => ({ key: `soil-${item.id}`, date: item.sample_date, soil: item })),
  ].sort((left, right) => right.date.localeCompare(left.date));
  const latestTreatment = [...treatments].sort((left, right) => right.treatment_date.localeCompare(left.treatment_date))[0];
  const latestVisit = [...visits].sort((left, right) => right.visit_date.localeCompare(left.visit_date))[0];

  function treatmentEntry(item: Treatment) {
    const Icon = operationIcon(item.operation_type);
    return (
      <li key={`treatment-${item.id}`} className="relative pl-10">
        <TimelineDot icon={Icon} accent />
        <article className="mx-card p-3 text-sm">
          {editing === item.id ? (
            <form className="space-y-3" onSubmit={(event) => void saveTreatment(event, item.id)}>
              {treatmentForm(item)}
              <div className="flex gap-2">
                <button className="mx-btn mx-btn-primary" type="submit">Запази</button>
                <button className="mx-btn mx-btn-quiet" type="button" onClick={() => setEditing("")}>Откажи</button>
              </div>
            </form>
          ) : (
            <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap">
              <span className="text-sm">{[bgDate(item.treatment_date), item.operation_type, treatmentLine(item), item.who || "Без име"].filter(Boolean).join(" · ")}</span>
              <button className="mx-tool shrink-0" type="button" onClick={() => setEditing(item.id)}>Промени</button>
              <button className="mx-tool mx-tool-danger shrink-0" type="button" onClick={() => void removeTreatment(item.id)}>Изтрий</button>
            </div>
          )}
        </article>
      </li>
    );
  }

  function visitEntry(item: Visit) {
    return (
      <li key={`visit-${item.id}`} className="relative pl-10">
        <TimelineDot icon={Eye} />
        <article className="mx-card p-3 text-sm">
          {editing === item.id ? (
            <form className="space-y-3" onSubmit={(event) => void saveVisit(event, item)}>
              <input className="mx-input" name="date" type="date" defaultValue={item.visit_date} required />
              <textarea className="mx-input" name="observation" defaultValue={item.observation ?? ""} rows={2} placeholder="Наблюдение" />
              <textarea className="mx-input" name="recommendation" defaultValue={item.recommendation ?? ""} rows={2} placeholder="Препоръка" />
              <FilePick name="photos" accept="image/*" multiple label="Качи снимки" hint="снимки от огледа" />
              <div className="flex gap-2">
                <button className="mx-btn mx-btn-primary" type="submit">Запази</button>
                <button className="mx-btn mx-btn-quiet" type="button" onClick={() => setEditing("")}>Откажи</button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-semibold">Визита</h4>
                <time className="shrink-0 text-xs mx-muted" dateTime={item.visit_date}>{bgDate(item.visit_date)}</time>
              </div>
              {item.observation ? <p className="mt-1">{item.observation}</p> : null}
              {item.recommendation ? <p className="mt-1 mx-muted">Препоръка: {item.recommendation}</p> : null}
              {(item.photos ?? []).length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {(item.photos ?? []).map((path) => photos[path] ? (
                    <button key={path} className="overflow-hidden rounded-lg border-0 p-0" type="button" onClick={() => {
                      const urls = visits.flatMap((visit) => (visit.photos ?? []).map((itemPath) => photos[itemPath]).filter(Boolean));
                      setGallery(urls);
                      setPhotoAt(Math.max(0, urls.indexOf(photos[path])));
                    }}>
                      <img className="h-24 w-24 object-cover" src={photos[path]} alt="Снимка от огледа" />
                    </button>
                  ) : null)}
                </div>
              ) : null}
              <EntryFooter who={item.who} onEdit={() => setEditing(item.id)} onDelete={() => void removeVisit(item.id)} />
            </>
          )}
        </article>
      </li>
    );
  }

  function soilEntry(item: Soil) {
    const values = [
      item.ph != null ? `pH ${item.ph}` : "",
      item.nitrogen != null ? `N ${item.nitrogen}` : "",
      item.phosphorus != null ? `P ${item.phosphorus}` : "",
      item.potassium != null ? `K ${item.potassium}` : "",
      item.organic != null ? `орг. ${item.organic}` : "",
    ].filter(Boolean).join(" · ") || "Без числа";
    return (
      <li key={`soil-${item.id}`} className="relative pl-10">
        <TimelineDot icon={FlaskConical} />
        <article className="mx-card p-3 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="font-semibold">Почвен анализ</h4>
            <time className="shrink-0 text-xs mx-muted" dateTime={item.sample_date}>{bgDate(item.sample_date)}</time>
          </div>
          <p className="mt-1 mx-muted">{values}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {item.pdf_path && docs[item.pdf_path] ? <a className="text-xs font-medium underline" href={docs[item.pdf_path]} target="_blank" rel="noreferrer">PDF</a> : <span />}
            <button className="mx-tool mx-tool-danger" type="button" onClick={() => void removeSoil(item.id)}>Изтрий</button>
          </div>
        </article>
      </li>
    );
  }

  return (
    <aside className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--mx-line)] bg-[var(--mx-card)] text-[var(--mx-ink)]">
      <header className="shrink-0 border-b border-[var(--mx-line)] px-4 py-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="truncate text-sm font-semibold tracking-tight">{localName || name}</h2>
              <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--mx-muted)]">{areaDka != null ? `${areaDka} дка` : "Без площ"}</span>
            </div>
            <p className="mt-0.5 truncate text-xs text-[var(--mx-muted)]">
              {crop || "Без култура"}
              {localName ? ` · от файла: ${name}` : ""}
            </p>
          </div>
          <button className="mx-btn mx-btn-quiet hidden h-8 w-8 min-h-0 shrink-0 place-items-center rounded-lg p-0 lg:grid" type="button" aria-label="Затвори" title="Затвори" onClick={onClose}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <input className="mx-input mt-3 h-9 min-h-0 py-1 text-sm" placeholder="Име на нивата" aria-label="Име на нивата" value={localName} onChange={(e) => setLocalName(e.target.value)} onBlur={() => void saveLocalName()} onKeyDown={commitMeta} />
        <div className="mt-2 flex items-center gap-2">
          {onOpenHistory ? (
            <button className="mx-tool" type="button" onClick={onOpenHistory}>История</button>
          ) : (
            <nav role="tablist" aria-label="Раздели на нивата" className="flex min-w-0 items-center gap-1.5">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  id={`inspector-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  aria-controls={`inspector-panel-${item.id}`}
                  className={tab === item.id ? "mx-tool mx-tool-primary" : "mx-tool"}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}
          <button className="mx-tool mx-tool-primary ml-auto" type="button" onClick={() => openComposer("operation")}>
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Операция
          </button>
        </div>
      </header>

      <div id={`inspector-panel-${tab}`} role="tabpanel" aria-labelledby={`inspector-tab-${tab}`} className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        {error ? <p role="alert" className="mx-note mx-note-danger">{error}</p> : null}
        {done ? <p role="status" className="mx-note">{done}</p> : null}
        {harvestAfter ? (
          <p className={harvestBlocked ? "mx-note mx-note-danger" : "mx-note"}>
            {harvestBlocked ? `Жътва след ${bgDate(harvestAfter)}` : `Карантината е минала (${bgDate(harvestAfter)})`}
          </p>
        ) : null}

        {composer === "operation" ? (
          <form className="mx-card space-y-2 p-3" onSubmit={addTreatment}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Въведи обработка</h3>
              <button className="mx-btn mx-btn-quiet" type="button" onClick={() => setComposer(null)}>Откажи</button>
            </div>
            {treatmentForm()}
            <button className="mx-btn mx-btn-primary w-full" type="submit" disabled={busy}>Запиши</button>
          </form>
        ) : null}

        {composer === "visit" ? (
          <form className="mx-card space-y-3 p-4" onSubmit={addVisit}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Нова визита</h3>
              <button className="mx-btn mx-btn-quiet" type="button" onClick={() => setComposer(null)}>Откажи</button>
            </div>
            <input className="mx-input" name="date" type="date" defaultValue={today()} required />
            <textarea className="mx-input" name="observation" placeholder="Наблюдение" rows={2} />
            <textarea className="mx-input" name="recommendation" placeholder="Препоръка" rows={2} />
            <FilePick name="photos" accept="image/*" multiple label="Качи снимки" hint="снимки от огледа" />
            <button className="mx-btn mx-btn-primary w-full" type="submit" disabled={busy}>Запиши</button>
          </form>
        ) : null}

        {(onOpenHistory || tab === "overview") ? (
          <>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--mx-line)] bg-[var(--mx-line)]">
              <Metric label="Площ" value={areaDka != null ? `${areaDka} дка` : "Няма"} />
              <Metric label="Култура" value={crop || "Няма"} hint={variety || undefined} />
              <Metric label="Сеитба" value={sowingDate ? bgDate(sowingDate) : "Няма"} />
              <Metric label="Предшественик" value={previousCrop || "Няма"} />
              <Metric label="Последна обработка" value={latestTreatment ? bgDate(latestTreatment.treatment_date) : "Няма"} hint={latestTreatment?.operation_type} />
              <Metric label="Последна визита" value={latestVisit ? bgDate(latestVisit.visit_date) : "Няма"} hint={latestVisit?.observation ?? undefined} />
            </dl>

            <details className="mx-disclosure">
              <summary>Добави към план</summary>
              <div className="pb-3">
                <label className="mx-label">
                  План
                  <select className="mx-input" value={planPick} onChange={(event) => void addFieldToPlan(event.target.value)}>
                    <option value="">Избери план</option>
                    {plans.map((plan) => {
                      const kind = plan.operation_type.split(" · ").pop() || plan.operation_type;
                      const title = plan.product ? `${kind} · ${plan.product}` : plan.operation_type;
                      return <option key={plan.id} value={plan.id}>{title} · {plan.planned_dka} дка</option>;
                    })}
                  </select>
                </label>
                {plans.length === 0 ? <p className="mt-2 text-xs mx-muted">Няма план за тази година. Създай го от меню Планове.</p> : null}
              </div>
            </details>

            <details className="mx-disclosure">
              <summary>Нива: име, цвят, култура</summary>
              <div className="space-y-3 pb-3">
                <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void saveLocalName(); }}>
                  <input className="mx-input" aria-label="Име на нивата" placeholder="Твое име" value={localName} onChange={(event) => setLocalName(event.target.value)} />
                  <button className="mx-btn mx-btn-primary" disabled={busy}>Запиши</button>
                </form>
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Цвят на нивата">
                  <span className="text-xs mx-muted">Избери цвят:</span>
                  {COLORS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-label={`Цвят ${item}`}
                      aria-pressed={color === item}
                      className="h-7 w-7 rounded-full border border-[var(--mx-line)]"
                      style={{ background: item, outline: color === item ? "2px solid var(--mx-ink)" : "none", outlineOffset: 2 }}
                      onClick={() => void saveColor(item)}
                    />
                  ))}
                  <input className="h-7 w-7 cursor-pointer rounded-full" type="color" aria-label="Друг цвят" value={color} onChange={(event) => void saveColor(event.target.value)} />
                </div>
                <form className="grid grid-cols-2 gap-2" onSubmit={(e) => { e.preventDefault(); void saveParcelMeta(); }}>
                  <input className="mx-input" aria-label="Култура" placeholder="Култура" list="crops" value={crop} onChange={(e) => setCrop(e.target.value)} />
                  <input className="mx-input" aria-label="Сезон" placeholder="Сезон" value={cropSeason} onChange={(e) => setCropSeason(e.target.value)} />
                  <input className="mx-input" aria-label="Сорт" placeholder="Сорт / хибрид" value={variety} onChange={(e) => setVariety(e.target.value)} />
                  <input className="mx-input" aria-label="Дата на сеитба" type="date" value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} />
                  <input className="col-span-2 mx-input" aria-label="Предшественик" placeholder="Предшественик" list="crops" value={previousCrop} onChange={(e) => setPreviousCrop(e.target.value)} />
                  <datalist id="crops">{CROPS.map((name) => <option key={name} value={name} />)}</datalist>
                  <button className="mx-btn mx-btn-primary col-span-2 w-full" disabled={busy}>Запиши културата</button>
                </form>
              </div>
            </details>

            <details className="mx-disclosure">
              <summary>Почвен анализ · {soils.length}</summary>
              <form className="space-y-3 pb-3" onSubmit={addSoil}>
                <input className="mx-input" name="date" type="date" aria-label="Дата на анализа" defaultValue={today()} required />
                <div className="grid grid-cols-3 gap-2">
                  <input className="mx-input" name="ph" placeholder="pH" aria-label="pH" />
                  <input className="mx-input" name="n" placeholder="N" aria-label="Азот N" />
                  <input className="mx-input" name="p" placeholder="P" aria-label="Фосфор P" />
                  <input className="mx-input" name="k" placeholder="K" aria-label="Калий K" />
                  <input className="col-span-2 mx-input" name="organic" placeholder="Органично" aria-label="Органично вещество" />
                </div>
                <FilePick name="pdf" accept="application/pdf" label="Качи PDF" hint="почвен анализ" />
                <button className="mx-btn mx-btn-primary w-full" type="submit" disabled={busy}>Запиши анализа</button>
              </form>
            </details>
          </>
        ) : null}

        {!onOpenHistory && tab === "history" ? (
          <section aria-label="Хронология на операциите">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Хронология · {timeline.length}</h3>
              <button className="mx-btn mx-btn-quiet" type="button" onClick={() => openComposer("visit")}>
                <Eye className="h-4 w-4" aria-hidden />
                Визита
              </button>
            </div>
            {timeline.length === 0 ? <p className="text-sm mx-muted">Още няма записани операции, визити или анализи.</p> : null}
            <div className="relative">
              {timeline.length > 1 ? <span aria-hidden className="absolute bottom-4 left-[0.8125rem] top-4 w-px bg-[var(--mx-line)]" /> : null}
              <ol className="relative space-y-3">
                {timeline.map((entry) => entry.treatment ? treatmentEntry(entry.treatment) : entry.visit ? visitEntry(entry.visit) : entry.soil ? soilEntry(entry.soil) : null)}
              </ol>
            </div>
          </section>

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
            <button className="mx-btn" type="button" onClick={() => setGallery([])}>Затвори</button>
            <span className="text-sm text-white">{photoAt + 1} / {gallery.length}</span>
          </div>
          <img className="mx-auto max-h-[70vh] max-w-full flex-1 object-contain" src={gallery[photoAt]} alt="Снимка от огледа" onClick={(event) => event.stopPropagation()} />
          <div className="flex justify-center gap-3 p-3">
            <button className="mx-btn" type="button" onClick={(event) => { event.stopPropagation(); setPhotoAt((index) => Math.max(0, index - 1)); }} disabled={photoAt === 0}>Назад</button>
            <button className="mx-btn" type="button" onClick={(event) => { event.stopPropagation(); setPhotoAt((index) => Math.min(gallery.length - 1, index + 1)); }} disabled={photoAt === gallery.length - 1}>Напред</button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
