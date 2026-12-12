"use client";

type Props = {
  query: string;
  crop: string;
  year: string;
  crops: string[];
  years: string[];
  onQuery: (value: string) => void;
  onCrop: (value: string) => void;
  onYear: (value: string) => void;
  onNewYear: () => void;
  onDeleteYear: () => void;
  onExportYear: () => void;
  hideActions?: boolean;
};

export function FieldFilters({ query, crop, year, crops, years, onQuery, onCrop, onYear, onNewYear, onDeleteYear, onExportYear, hideActions, hideSearch }: Props & { hideSearch?: boolean }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_10rem_8rem_auto]">
      {hideSearch ? null : <input className="w-full rounded border border-black/10 bg-white px-3 py-2 text-sm" placeholder="Търси нива" value={query} onChange={(e) => onQuery(e.target.value)} />}
      <select className="rounded border border-black/10 bg-white px-3 py-2 text-sm" value={crop} onChange={(e) => onCrop(e.target.value)}>
        <option value="">Всички култури</option>
        {crops.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
      <select className="rounded border border-black/10 bg-white px-3 py-2 text-sm" value={year} onChange={(e) => onYear(e.target.value)}>
        {years.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
      {hideActions ? null : (
      <div className="flex flex-wrap gap-2">
        <button className="rounded border border-black/10 bg-white px-3 py-2 text-sm" type="button" onClick={onNewYear}>Нова година</button>
        <button className="rounded border border-black/10 bg-white px-3 py-2 text-sm text-red-700" type="button" onClick={onDeleteYear} disabled={!year}>Изтрий година</button>
        <button className="rounded border border-black/10 bg-white px-3 py-2 text-sm" type="button" onClick={onExportYear} disabled={!year}>Годината</button>
      </div>
      )}
    </div>
  );
}
