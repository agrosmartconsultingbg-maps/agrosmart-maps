import { cropTotals } from "@/lib/field-filter";

const chipClass = "mx-chip shrink-0 whitespace-nowrap px-1.5 py-0.5 text-[10px] leading-tight";

export function CropBar({ data, crop, onCrop }: { data: GeoJSON.FeatureCollection | null; crop?: string; onCrop?: (value: string) => void }) {
  const rows = cropTotals(data);
  const total = rows.reduce((sum, row) => sum + row.dka, 0);
  if (rows.length === 0) return null;
  const pick = (value: string) => onCrop?.(crop === value ? "" : value);
  return (
    <div role="group" aria-label="Филтър по култура" className="flex flex-nowrap items-center gap-1 overflow-x-auto pb-1">
      <button className={chipClass} type="button" aria-pressed={!crop} onClick={() => onCrop?.("")}>
        <span>Всички · {Math.round(total * 100) / 100} дка</span>
      </button>
      {rows.map((row) => {
        const label = `${row.crop} · ${row.dka} дка · ${row.pct}%`;
        return (
          <button key={row.crop} className={chipClass} type="button" title={label} aria-pressed={crop === row.crop} onClick={() => pick(row.crop)}>
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
