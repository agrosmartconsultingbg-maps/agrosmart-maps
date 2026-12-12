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

function factLine(item: ReportRow) {
  return [
    filled("обработени дка", item.treated_dka),
    filled("препарат", item.product),
    filled("доза", item.norm),
    filled("фаза", item.bbch),
    filled("вятър", item.wind),
    filled("температура", item.temp_c),
    filled("влажност", item.humidity),
    filled("добив кг/дка", item.yield_kg),
    filled("карантина дни", item.phi_days),
    filled("поливане мм", item.water_mm),
    filled("изписано", item.used_qty),
    item.photos && Number(item.photos) > 0 ? `снимки: ${item.photos}` : "",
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
          <h3 className="text-base">{block}</h3>
          {block !== items[0]?.block && items[0]?.block ? <p className="text-xs text-black/40">от файла: {items[0].block}</p> : null}
          <p className="text-xs text-black/50">{fieldLine(items[0])}</p>
          <ul className="mt-2 space-y-2">
            {[...items].sort((left, right) => String(right.event_date ?? "").localeCompare(String(left.event_date ?? ""))).map((item, index) => {
              const facts = factLine(item);
              const kind = KIND[item.kind ?? ""] ?? item.kind;
              return (
                <li key={`${block}-${index}`} className="rounded bg-white px-3 py-2 text-sm">
                  <div className="font-medium">{[bgDate(item.event_date), kind, item.kind === "treatment" ? item.detail : ""].filter(Boolean).join(" · ")}</div>
                  {item.kind === "visit" && item.observation ? <div className="text-black/80">Наблюдение: {item.observation}</div> : null}
                  {item.recommendation ? <div className="text-black/80">Препоръка: {item.recommendation}</div> : null}
                  {facts ? <div className="text-black/70">{facts}</div> : null}
                  {item.notes ? <div className="text-black/70">Бележка: {item.notes}</div> : null}
                  {item.season ? <div className="text-xs text-black/40">Сезон на записа: {item.season}</div> : null}
                  {item.who ? <div className="mt-1 text-xs text-black/40">{item.who}</div> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
