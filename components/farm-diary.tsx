"use client";

export type ReportRow = {
  kind?: string | null;
  block?: string | null;
  area_dka?: number | string | null;
  crop?: string | null;
  event_date?: string | null;
  detail?: string | null;
  product?: string | null;
  norm?: string | null;
  notes?: string | null;
  who?: string | null;
};

function bgDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("bg-BG");
}

export function FarmDiary({ rows, onClose, onDownload }: { rows: ReportRow[]; onClose: () => void; onDownload: () => void }) {
  const groups = new Map<string, ReportRow[]>();
  for (const row of rows) {
    const name = row.block || "Без блок";
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return (
    <div className="fixed inset-0 z-[720] overflow-auto bg-[#f4f0e8]">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-[#e8b923] px-3 py-3 text-white" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}>
        <button className="text-sm" type="button" onClick={onClose}>Затвори</button>
        <h2 className="text-base">Дневник</h2>
        <button className="text-sm" type="button" onClick={onDownload}>Файл</button>
      </div>
      {rows.length === 0 ? <p className="p-4 text-sm">Няма записи за четене. Отвори стопанството веднъж с интернет.</p> : null}
      {[...groups.entries()].map(([block, items]) => (
        <section key={block} className="border-b border-black/10 px-4 py-3">
          <h3 className="text-base">{block}</h3>
          <p className="text-xs text-black/50">{[items[0]?.crop, items[0]?.area_dka != null ? `${items[0].area_dka} дка` : ""].filter(Boolean).join(" · ")}</p>
          <ul className="mt-2 space-y-2">
            {[...items].sort((left, right) => String(right.event_date ?? "").localeCompare(String(left.event_date ?? ""))).map((item, index) => (
              <li key={`${block}-${index}`} className="rounded bg-white px-3 py-2 text-sm">
                <div className="font-medium">{[bgDate(item.event_date), item.kind, item.detail].filter(Boolean).join(" · ")}</div>
                <div className="text-black/70">{[item.product, item.norm, item.notes].filter(Boolean).join(" · ")}</div>
                {item.who ? <div className="mt-1 text-xs text-black/40">{item.who}</div> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
