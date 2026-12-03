import { cropTotals } from "@/lib/field-filter";

export function CropBar({ data, scroll }: { data: GeoJSON.FeatureCollection | null; scroll?: boolean }) {
  const rows = cropTotals(data);
  const total = rows.reduce((sum, row) => sum + row.dka, 0);
  if (rows.length === 0) return null;
  if (scroll) {
    return (
      <div className="flex h-7 items-center gap-3 overflow-x-auto px-3 text-xs whitespace-nowrap">
        <span className="font-medium">Общо {Math.round(total * 100) / 100} дка</span>
        {rows.map((row) => (
          <span key={row.crop}>{row.crop} {row.dka} дка · {row.pct}%</span>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-black/10 px-4 py-2 text-xs text-black/70 sm:px-6">
      <span className="font-medium text-black">Общо {Math.round(total * 100) / 100} дка</span>
      {rows.map((row) => (
        <span key={row.crop}>{row.crop} {row.dka} дка · {row.pct}%</span>
      ))}
    </div>
  );
}
