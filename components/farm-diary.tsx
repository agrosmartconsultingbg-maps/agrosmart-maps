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

function recordParts(item: ReportRow) {
  const kind = KIND[item.kind ?? ""] ?? item.kind ?? "";
  const body = [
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
  ].filter(Boolean).join(" · ");
  return {
    date: bgDate(item.event_date),
    name: item.local_name || item.block || "",
    dka: item.area_dka != null ? `${item.area_dka} дка` : "",
    crop: item.crop || "",
    kind,
    body,
    who: item.who || "",
  };
}

export function FarmDiary({ rows, onClose, onDownload }: { rows: ReportRow[]; onClose: () => void; onDownload: () => void }) {
  return (
    <div className="mx-overlay z-[720]">
      <div className="mx-overlay-header" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}>
        <button className="mx-btn mx-btn-quiet" type="button" onClick={onClose}>Затвори</button>
        <h2 className="text-base font-semibold">Дневник</h2>
        <button className="mx-btn" type="button" onClick={onDownload}>Експорт отчет</button>
      </div>
      {rows.length === 0 ? <p className="p-4 text-sm mx-muted">Няма записи за четене. Отвори стопанството веднъж с интернет.</p> : null}
      <ul className="space-y-3 p-4">
        {[...rows].sort((left, right) => String(right.event_date ?? "").localeCompare(String(left.event_date ?? ""))).map((item, index) => {
          const parts = recordParts(item);
          return (
            <li key={`${item.block}-${item.event_date}-${index}`} className="mx-card px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-medium">{parts.date}</span>
                <span>{parts.name}</span>
                <span className="mx-muted">{parts.dka}</span>
                {parts.crop ? <span className="mx-muted">{parts.crop}</span> : null}
                <span className="mx-badge">{parts.kind}</span>
              </div>
              {parts.body ? <p className="mt-1 whitespace-normal break-words text-[var(--mx-ink)]">{parts.body}</p> : null}
              {parts.who ? <p className="mt-1 text-xs mx-muted">{parts.who}</p> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
