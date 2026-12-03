export function downloadReport(name: string, rows: Record<string, string | number | null>[]) {
  const headers = ["вид", "блок", "дка", "култура", "сезон", "дата", "описание", "препарат", "норма", "бележка", "кой"];
  const keys = ["kind", "block", "area_dka", "crop", "crop_season", "event_date", "detail", "product", "norm", "notes", "who"];
  const escape = (value: string | number | null | undefined) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const lines = [headers.join(","), ...rows.map((row) => keys.map((key) => escape(row[key])).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadYearReport(name: string, rows: Record<string, string | number | null>[]) {
  const headers = ["вид", "блок", "дка", "култура", "сорт", "сезон", "дата", "обработка", "препарат", "норма", "фаза", "вятър", "температура", "влажност", "добив", "карантина", "поливане", "бележка", "кой"];
  const keys = ["kind", "block", "area_dka", "crop", "variety", "season", "event_date", "detail", "product", "norm", "bbch", "wind", "temp_c", "humidity", "yield_kg", "phi_days", "water_mm", "notes", "who"];
  const escape = (value: string | number | null | undefined) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const lines = [headers.join(","), ...rows.map((row) => keys.map((key) => escape(row[key])).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
