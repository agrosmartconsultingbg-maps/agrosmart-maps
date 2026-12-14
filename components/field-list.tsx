type Hit = { id: string; name: string; areaDka: number | null };
export type FieldPlanProgress = { done: number; remain: number; donePct: number; remainPct: number };

export function fieldsTitle(crop?: string, plan?: string) {
  if (plan) return `План: ${plan}`;
  if (crop) return `Ниви: ${crop}`;
  return "Ниви";
}

function shown(feature: GeoJSON.Feature) {
  return String(feature.properties?.local_name || feature.properties?.block_name || "");
}

export function FieldSwatch({ color }: { color?: string | null }) {
  return <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-[var(--mx-line)]" style={{ background: color || "#c4a35a" }} />;
}

export function FieldList({ data, selectedId, crop, plan, progress, onSelect, onRemove, onStop }: { data: GeoJSON.FeatureCollection; selectedId?: string; crop?: string; plan?: string; progress?: Record<string, FieldPlanProgress>; onSelect: (field: Hit) => void; onRemove?: (id: string) => void; onStop?: () => void }) {
  const rows = [...data.features].sort((left, right) => shown(left).localeCompare(shown(right), "bg"));
  const title = fieldsTitle(crop, plan);
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[var(--mx-line)] bg-[var(--mx-card)] text-[var(--mx-ink)]">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--mx-line)] px-4 py-3">
        <h2 className="min-w-0 truncate text-sm font-semibold tracking-tight">{title} · {rows.length}</h2>
        {onStop ? <button className="mx-tool mx-tool-danger shrink-0" type="button" onClick={onStop}>Прекрати плана</button> : null}
      </div>
      {rows.length === 0 ? <p className="p-4 text-sm text-[var(--mx-muted)]">Няма ниви за този филтър.</p> : null}
      <ul className="min-h-0 flex-1 divide-y divide-[var(--mx-line)] overflow-auto">
        {rows.map((feature) => {
          const id = String(feature.properties?.field_id ?? feature.id ?? "");
          const file = String(feature.properties?.block_name ?? "Блок");
          const local = String(feature.properties?.local_name ?? "");
          const cropName = String(feature.properties?.crop || "Неопределено");
          const area = feature.properties?.area_dka;
          const step = progress?.[id];
          const selectedRow = selectedId === id;
          return (
            <li key={id || file} className="flex items-stretch">
              <button
                type="button"
                aria-current={selectedRow ? "true" : undefined}
                className={`flex min-w-0 flex-1 items-center gap-3 border-0 px-4 py-2.5 text-left text-sm transition-colors duration-150 hover:bg-[var(--mx-muted-surface)] ${selectedRow ? "bg-[color-mix(in_srgb,var(--mx-accent)_12%,transparent)]" : ""}`}
                onClick={() => onSelect({ id, name: file, areaDka: area == null || area === "" ? null : Number(area) })}
              >
                <FieldSwatch color={String(feature.properties?.color || "")} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold tracking-tight">{local || file}</span>
                    {onRemove ? null : <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--mx-muted)]">{area ?? ""} дка</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-[var(--mx-muted)]">
                    {cropName}
                    {step ? <span className="tabular-nums"> · {step.donePct}%</span> : null}
                  </span>
                </span>
              </button>
              {onRemove ? (
                <div className="flex shrink-0 items-center gap-1 pr-2">
                  <span className="text-xs tabular-nums text-[var(--mx-muted)]">{area ?? ""} дка</span>
                  <button className="grid h-7 w-7 place-items-center rounded-lg text-sm text-[var(--mx-muted)] transition-colors hover:bg-[var(--mx-muted-surface)] hover:text-red-700" type="button" title="Махни от плана" onClick={() => onRemove(id)}>✕</button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
