"use client";

export type ReportRow = {
  kind?: string | null;
  block?: string | null;
  local_name?: string | null;
  block_code?: string | null;
  area_dka?: number | string | null;
  crop?: string | null;
  variety?: string | null;
  previous_crop?: string | null;
  crop_season?: string | null;
  sowing_date?: string | null;
  season?: string | null;
  event_date?: string | null;
  detail?: string | null;
  product?: string | null;
  norm?: string | null;
  treated_dka?: number | string | null;
  bbch?: string | null;
  wind?: string | null;
  temp_c?: string | null;
  humidity?: string | null;
  yield_kg?: number | string | null;
  phi_days?: number | string | null;
  water_mm?: number | string | null;
  used_qty?: number | string | null;
  observation?: string | null;
  recommendation?: string | null;
  notes?: string | null;
  photos?: number | string | null;
  who?: string | null;
};

const KIND: Record<string, string> = {
  treatment: "Обработка",
  visit: "Визита",
  soil: "Анализ",
  culture: "Култура",
};

function bgDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("bg-BG");
}

function filled(label: string, value: string | number | null | undefined) {
  if (value == null || value === "" || value === 0) return "";
  return `${label}: ${value}`;
}

function fieldLine(item: ReportRow) {
  return [
    item.local_name,
    item.block_code ? `код ${item.block_code}` : "",
    item.area_dka != null ? `${item.area_dka} дка` : "",
    item.crop,
    item.variety,
    item.previous_crop ? `предшественик ${item.previous_crop}` : "",
    item.crop_season,
    item.sowing_date ? `сеитба ${bgDate(item.sowing_date)}` : "",
  ].filter(Boolean).join(" · ");
}

function recordLine(item: ReportRow) {
  const kind = KIND[item.kind ?? ""] ?? item.kind;
  return [
    item.local_name || item.block,
    item.area_dka != null ? `${item.area_dka} дка` : "",
    item.crop,
    bgDate(item.event_date),
    kind,
    item.kind === "treatment" ? item.detail : "",
    item.observation,
    item.recommendation ? `препоръка ${item.recommendation}` : "",
    item.product,
    item.norm,
    filled("обработени дка", item.treated_dka),
    filled("фаза", item.bbch),
    filled("вятър", item.wind),
    filled("температура", item.temp_c),
    filled("влажност", item.humidity),
    filled("добив", item.yield_kg),
    filled("карантина", item.phi_days),
    filled("поливане", item.water_mm),
    filled("изписано", item.used_qty),
    item.notes,
    item.photos && Number(item.photos) > 0 ? `снимки ${item.photos}` : "",
    item.season ? `сезон ${item.season}` : "",
    item.who,
  ].filter(Boolean).join(" · ");
}

export function FarmDiary({ rows, onClose, onDownload }: { rows: ReportRow[]; onClose: () => void; onDownload: () => void }) {
  const groups = new Map<string, ReportRow[]>();
  for (const row of rows) {
    const name = row.local_name || row.block || "Без блок";
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return (
    <div className="fixed inset-0 z-[720] overflow-auto bg-[#f4f0e8]">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-[#e8b923] px-3 py-3 text-white" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}>
        <button className="text-sm" type="button" onClick={onClose}>Затвори</button>
        <h2 className="text-base">Дневник</h2>
        <button className="text-sm" type="button" onClick={onDownload}>Експорт отчет</button>
      </div>
      {rows.length === 0 ? <p className="p-4 text-sm">Няма записи за четене. Отвори стопанството веднъж с интернет.</p> : null}
      {[...groups.entries()].map(([block, items]) => (
        <section key={block} className="border-b border-black/10 px-4 py-3">
          <h3 className="text-base">{[block, items[0]?.area_dka != null ? `${items[0].area_dka} дка` : "", items[0]?.crop].filter(Boolean).join(" · ")}</h3>
          {block !== items[0]?.block && items[0]?.block ? <p className="text-xs text-black/40">от файла: {items[0].block}</p> : null}
          <ul className="mt-2 space-y-1">
            {[...items].sort((left, right) => String(right.event_date ?? "").localeCompare(String(left.event_date ?? ""))).map((item, index) => (
              <li key={`${block}-${index}`} className="rounded bg-white px-3 py-2 text-sm whitespace-nowrap">{recordLine(item)}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
