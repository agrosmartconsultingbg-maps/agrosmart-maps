export function filterFields(collection: GeoJSON.FeatureCollection | null, query: string, crop: string, year: string): GeoJSON.FeatureCollection {
  const features = (collection?.features ?? []).filter((feature) => {
    const name = String(feature.properties?.block_name ?? "").toLowerCase();
    const local = String(feature.properties?.local_name ?? "").toLowerCase();
    const fieldCrop = String(feature.properties?.crop ?? "");
    const season = String(feature.properties?.crop_season ?? "");
    const needle = query.trim().toLowerCase();
    const blockOk = !needle || name.includes(needle) || local.includes(needle);
    const cropOk = !crop || fieldCrop === crop;
    const yearOk = !year || season === year;
    return blockOk && cropOk && yearOk;
  });
  return { type: "FeatureCollection", features };
}

export function uniqueValues(collection: GeoJSON.FeatureCollection | null, key: string) {
  return [...new Set((collection?.features ?? []).map((feature) => String(feature.properties?.[key] ?? "").trim()).filter(Boolean))].sort();
}
