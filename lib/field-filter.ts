export type FieldSearchIndex = Record<string, string>;

type PlanForIndex = { operation_type: string; product: string | null; blocks?: { field_id: string }[] | null };
type HistoryForIndex = { variety?: string | null; treatments?: { operation_type?: string | null; product?: string | null }[] | null };

export function fieldId(feature: GeoJSON.Feature) {
  return String(feature.properties?.field_id ?? feature.id ?? "");
}

export function searchKey(season: string, id: string) {
  return `${season}:${id}`;
}

export function historyText(history: HistoryForIndex) {
  return [
    history.variety ?? "",
    ...(history.treatments ?? []).flatMap((item) => [item.operation_type ?? "", item.product ?? ""]),
  ].join(" ");
}

export function planIndex(plans: PlanForIndex[], season: string): FieldSearchIndex {
  const words: Record<string, string[]> = {};
  for (const plan of plans) {
    for (const block of plan.blocks ?? []) {
      const key = searchKey(season, String(block.field_id));
      words[key] = [...(words[key] ?? []), plan.operation_type, plan.product ?? ""];
    }
  }
  return Object.fromEntries(Object.entries(words).map(([key, parts]) => [key, parts.join(" ")]));
}

export function filterFields(
  collection: GeoJSON.FeatureCollection | null,
  query: string,
  crop: string,
  year: string,
  indexes: FieldSearchIndex[] = [],
): GeoJSON.FeatureCollection {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const features = (collection?.features ?? []).filter((feature) => {
    const fieldCrop = String(feature.properties?.crop ?? "");
    const season = String(feature.properties?.crop_season ?? "");
    const key = searchKey(year, fieldId(feature));
    const haystack = [
      feature.properties?.block_name,
      feature.properties?.local_name,
      fieldCrop,
      feature.properties?.variety,
      ...indexes.map((index) => index[key]),
    ]
      .map((part) => String(part ?? ""))
      .join(" ")
      .toLowerCase();
    const blockOk = tokens.every((token) => haystack.includes(token));
    const cropOk = !crop || (crop === "Неопределено" ? !fieldCrop.trim() : fieldCrop === crop);
    const yearOk = !year || !season || season === year;
    return blockOk && cropOk && yearOk;
  });
  return { type: "FeatureCollection", features };
}

export function uniqueValues(collection: GeoJSON.FeatureCollection | null, key: string) {
  return [...new Set((collection?.features ?? []).map((feature) => String(feature.properties?.[key] ?? "").trim()).filter(Boolean))].sort();
}

export function cropTotals(collection: GeoJSON.FeatureCollection | null) {
  const rows = new Map<string, number>();
  let total = 0;
  for (const feature of collection?.features ?? []) {
    const area = Number(feature.properties?.area_dka ?? 0);
    const crop = String(feature.properties?.crop ?? "").trim() || "Неопределено";
    total += area;
    rows.set(crop, (rows.get(crop) ?? 0) + area);
  }
  return [...rows.entries()]
    .map(([crop, dka]) => ({ crop, dka: Math.round(dka * 100) / 100, pct: total ? Math.round((dka / total) * 100) : 0 }))
    .sort((left, right) => right.dka - left.dka);
}

export function nextSeason(years: string[]) {
  const last = [...years].sort().at(-1) ?? "";
  const full = last.match(/(\d{4})-(\d{4})/);
  if (full) {
    const start = Number(full[2]);
    return `${start}-${start + 1}`;
  }
  const match = last.match(/(\d{2})-(\d{2})/);
  if (!match) return "27-28";
  const start = Number(match[2]);
  return `${String(start).padStart(2, "0")}-${String(start + 1).padStart(2, "0")}`;
}
