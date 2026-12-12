import { cropTotals } from "@/lib/field-filter";

const SHADES = [100, 72, 48, 30, 18];

function shade(index: number) {
  return `color-mix(in srgb, var(--mx-accent) ${SHADES[index % SHADES.length]}%, var(--mx-muted-surface))`;
}

export function CropBar({ data, scroll, crop, onCrop }: { data: GeoJSON.FeatureCollection | null; scroll?: boolean; crop?: string; onCrop?: (value: string) => void }) {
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
      <div role="group" aria-label="Филтър по култура" className={`flex items-center gap-2 ${scroll ? "overflow-x-auto whitespace-nowrap" : "flex-wrap"}`}>
        <button className="mx-chip shrink-0" type="button" aria-pressed={!crop} onClick={() => onCrop?.("")}>
          Всички · {Math.round(total * 100) / 100} дка
        </button>
        {rows.map((row) => (
          <button key={row.crop} className="mx-chip shrink-0" type="button" aria-pressed={crop === row.crop} onClick={() => pick(row.crop)}>
            {row.crop} · {row.dka} дка · {row.pct}%
          </button>
        ))}
      </div>
    </div>
  );
}
