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
  hideSearch?: boolean;
};

export function FieldFilters({ query, crop, year, crops, years, onQuery, onCrop, onYear, onNewYear, onDeleteYear, onExportYear, hideActions, hideSearch }: Props) {
  return (
    <div className="grid gap-2">
      {hideSearch ? null : (
        <input className="mx-input" type="search" aria-label="Търси нива" placeholder="Търси нива" value={query} onChange={(event) => onQuery(event.target.value)} />
      )}
      <div className="grid grid-cols-2 gap-2">
        <select className="mx-input" aria-label="Култура" value={crop} onChange={(event) => onCrop(event.target.value)}>
          <option value="">Всички култури</option>
          {crops.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select className="mx-input" aria-label="Година" value={year} onChange={(event) => onYear(event.target.value)}>
          {years.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      {hideActions ? null : (
        <div className="flex flex-wrap gap-2">
          <button className="mx-btn mx-btn-quiet px-2 text-xs" type="button" onClick={onNewYear}>Нова година</button>
          <button className="mx-btn mx-btn-quiet px-2 text-xs" type="button" onClick={onExportYear} disabled={!year}>Годината</button>
          <button className="mx-btn mx-btn-danger px-2 text-xs" type="button" onClick={onDeleteYear} disabled={!year}>Изтрий година</button>
        </div>
      )}
    </div>
  );
}
