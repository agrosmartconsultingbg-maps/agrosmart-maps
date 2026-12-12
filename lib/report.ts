export const REPORT_HEADERS = [
  "вид",
  "блок",
  "твое име",
  "код",
  "дка на блока",
  "култура",
  "сорт",
  "предшественик",
  "сезон на нивата",
  "дата на сеитба",
  "сезон на записа",
  "дата",
  "обработка / наблюдение",
  "препарат",
  "доза",
  "обработени дка",
  "фаза BBCH",
  "вятър",
  "температура",
  "влажност",
  "добив кг/дка",
  "карантина дни",
  "поливане мм",
  "изписано от склада",
  "наблюдение",
  "препоръка",
  "бележка",
  "снимки",
  "кой",
];

export const REPORT_KEYS = [
  "kind",
  "block",
  "local_name",
  "block_code",
  "area_dka",
  "crop",
  "variety",
  "previous_crop",
  "crop_season",
  "sowing_date",
  "season",
  "event_date",
  "detail",
  "product",
  "norm",
  "treated_dka",
  "bbch",
  "wind",
  "temp_c",
  "humidity",
  "yield_kg",
  "phi_days",
  "water_mm",
  "used_qty",
  "observation",
  "recommendation",
  "notes",
  "photos",
  "who",
];

const KIND_BG: Record<string, string> = {
  treatment: "обработка",
  visit: "визита",
  soil: "анализ",
  culture: "култура",
};

function escape(value: string | number | null | undefined) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export function downloadReport(name: string, rows: Record<string, string | number | null>[]) {
  const lines = [
    REPORT_HEADERS.join(","),
    ...rows.map((row) => REPORT_KEYS.map((key) => {
      const value = key === "kind" ? (KIND_BG[String(row[key] ?? "")] ?? row[key]) : row[key];
      return escape(value);
    }).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadYearReport(name: string, rows: Record<string, string | number | null>[]) {
  downloadReport(name, rows);
}
