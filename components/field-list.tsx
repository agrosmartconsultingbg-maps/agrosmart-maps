type Hit = { id: string; name: string; areaDka: number | null };
export type FieldPlanProgress = { done: number; remain: number; donePct: number; remainPct: number };

export function fieldsTitle(crop?: string, plan?: string) {
  if (crop && plan) return `Ниви: ${crop} · ${plan}`;
  if (crop) return `Ниви: ${crop}`;
  if (plan) return `Ниви: ${plan}`;
  return "Ниви";
}

function shown(feature: GeoJSON.Feature) {
  return String(feature.properties?.local_name || feature.properties?.block_name || "");
}

export function FieldSwatch({ color }: { color?: string | null }) {
  return <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/20" style={{ background: color || "#c4a35a" }} />;
}

export function FieldList({ data, selectedId, crop, plan, progress, onSelect }: { data: GeoJSON.FeatureCollection; selectedId?: string; crop?: string; plan?: string; progress?: Record<string, FieldPlanProgress>; onSelect: (field: Hit) => void }) {
  const rows = [...data.features].sort((left, right) => shown(left).localeCompare(shown(right), "bg"));
  const title = fieldsTitle(crop, plan);
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-black/10 bg-white/70">
      <h2 className="shrink-0 border-b border-black/10 px-3 py-2 text-sm">{title} · {rows.length}</h2>
      {rows.length === 0 ? <p className="p-3 text-sm text-black/50">Няма ниви за този филтър.</p> : null}
      <ul className="min-h-0 flex-1 divide-y divide-black/5 overflow-auto">
        {rows.map((feature) => {
          const id = String(feature.properties?.field_id ?? feature.id ?? "");
          const file = String(feature.properties?.block_name ?? "Блок");
          const local = String(feature.properties?.local_name ?? "");
          const crop = String(feature.properties?.crop || "Неопределено");
          const area = feature.properties?.area_dka;
          const step = progress?.[id];
          return (
            <li key={id || file}>
              <button className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-black/5 ${selectedId === id ? "bg-[#234237]/10" : ""}`} type="button" onClick={() => onSelect({ id, name: file, areaDka: area == null || area === "" ? null : Number(area) })}>
                <FieldSwatch color={String(feature.properties?.color || "")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{local || file}</span>
                  <span className="block truncate text-xs text-black/50">{[local ? file : "", crop].filter(Boolean).join(" · ")}</span>
                  {step ? (
                    <span className="block text-xs">
                      <span className="text-green-700">{step.done} дка · {step.donePct}%</span>
                      {" · "}
                      <span className="text-red-700">остават {step.remain} дка · {step.remainPct}%</span>
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-black/70">{area ?? ""} дка</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
