import { cropTotals } from "@/lib/field-filter";

export function CropBar({ data, scroll, crop, onCrop }: { data: GeoJSON.FeatureCollection | null; scroll?: boolean; crop?: string; onCrop?: (value: string) => void }) {
  const rows = cropTotals(data);
  const total = rows.reduce((sum, row) => sum + row.dka, 0);
  if (rows.length === 0) return null;
  const pick = (value: string) => onCrop?.(crop === value ? "" : value);
  if (scroll) {
    return (
      <div className="flex h-7 items-center gap-3 overflow-x-auto px-3 text-xs whitespace-nowrap">
        <button className={!crop ? "font-medium" : ""} type="button" onClick={() => onCrop?.("")}>Общо {Math.round(total * 100) / 100} дка</button>
        {rows.map((row) => (
          <button key={row.crop} className={crop === row.crop ? "font-medium underline" : ""} type="button" onClick={() => pick(row.crop)}>{row.crop} {row.dka} дка · {row.pct}%</button>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-black/10 px-4 py-2 text-xs text-black/70 sm:px-6">
      <button className={!crop ? "font-medium text-black" : "font-medium"} type="button" onClick={() => onCrop?.("")}>Общо {Math.round(total * 100) / 100} дка</button>
      {rows.map((row) => (
        <button key={row.crop} className={crop === row.crop ? "font-medium text-black underline" : "hover:text-black"} type="button" onClick={() => pick(row.crop)}>{row.crop} {row.dka} дка · {row.pct}%</button>
      ))}
    </div>
  );
}
