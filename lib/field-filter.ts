export function filterFields(collection: GeoJSON.FeatureCollection | null, query: string, crop: string, year: string): GeoJSON.FeatureCollection {
  const features = (collection?.features ?? []).filter((feature) => {
    const name = String(feature.properties?.block_name ?? "").toLowerCase();
    const local = String(feature.properties?.local_name ?? "").toLowerCase();
    const fieldCrop = String(feature.properties?.crop ?? "");
    const season = String(feature.properties?.crop_season ?? "");
    const needle = query.trim().toLowerCase();
    const blockOk = !needle || name.includes(needle) || local.includes(needle);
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
