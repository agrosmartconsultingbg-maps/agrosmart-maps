import { cropTotals } from "@/lib/field-filter";

const SHADES = [100, 72, 48, 30, 18];
const chipClass = "mx-chip min-w-0 justify-center px-2 py-1 text-xs";

function shade(index: number) {
  return `color-mix(in srgb, var(--mx-accent) ${SHADES[index % SHADES.length]}%, var(--mx-muted-surface))`;
}

export function CropBar({ data, crop, onCrop }: { data: GeoJSON.FeatureCollection | null; crop?: string; onCrop?: (value: string) => void }) {
  const rows = cropTotals(data);
  const total = rows.reduce((sum, row) => sum + row.dka, 0);
  if (rows.length === 0) return null;
  const pick = (value: string) => onCrop?.(crop === value ? "" : value);
  return (
    <div className="space-y-2">
      <div className="mx-meter" aria-hidden>
        {rows.map((row, index) => (
          <span key={row.crop} title={`${row.crop}: ${row.pct}%`} style={{ width: `${row.pct}%`, background: shade(index) }} />
        ))}
      </div>
      <div role="group" aria-label="Филтър по култура" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-9">
        <button className={chipClass} type="button" aria-pressed={!crop} onClick={() => onCrop?.("")}>
          <span className="truncate">Всички · {Math.round(total * 100) / 100} дка</span>
        </button>
        {rows.map((row) => {
          const label = `${row.crop} · ${row.dka} дка · ${row.pct}%`;
          return (
            <button key={row.crop} className={chipClass} type="button" title={label} aria-pressed={crop === row.crop} onClick={() => pick(row.crop)}>
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
