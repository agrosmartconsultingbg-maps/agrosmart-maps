"use client";

import { useState } from "react";
import type { Block, FieldCollection } from "@/types/fields";

const NAME_KEYS = ["name", "ime", "naimenovanie", "block", "blok", "kod", "nomer"];

function pickName(properties: Record<string, unknown> | null, index: number) {
  if (!properties) return `Блок ${index + 1}`;
  const entries = Object.entries(properties);
  for (const key of NAME_KEYS) {
    const found = entries.find(([name]) => name.toLowerCase() === key);
    if (found && found[1] != null && String(found[1]).trim()) return String(found[1]);
  }
  return `Блок ${index + 1}`;
}

function ringAreaM2(ring: number[][]) {
  if (ring.length < 3) return 0;
  const lat0 = ring.reduce((sum, point) => sum + point[1], 0) / ring.length;
  const metersPerDegreeLat = 111320;
  const metersPerDegreeLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
  let area = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    area += x1 * metersPerDegreeLon * y2 * metersPerDegreeLat;
    area -= x2 * metersPerDegreeLon * y1 * metersPerDegreeLat;
  }
  return Math.abs(area) / 2;
}

function featureAreaM2(feature: GeoJSON.Feature) {
  const geometry = feature.geometry;
  if (!geometry) return 0;
  if (geometry.type === "Polygon") {
    return geometry.coordinates.reduce(
      (sum, ring, index) => sum + (index === 0 ? ringAreaM2(ring) : -ringAreaM2(ring)),
      0,
    );
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.reduce(
      (sum, polygon) =>
        sum +
        polygon.reduce(
          (inner, ring, index) => inner + (index === 0 ? ringAreaM2(ring) : -ringAreaM2(ring)),
          0,
        ),
      0,
    );
  }
  return 0;
}

function asCollection(parsed: unknown): GeoJSON.FeatureCollection {
  if (Array.isArray(parsed)) {
    return {
      type: "FeatureCollection",
      features: parsed.flatMap((item) =>
        item && typeof item === "object" && "features" in item
          ? (item as GeoJSON.FeatureCollection).features
          : [],
      ),
    };
  }
  if (parsed && typeof parsed === "object" && "features" in parsed) {
    return parsed as GeoJSON.FeatureCollection;
  }
  throw new Error("ZIP-ът няма shapefile.");
}

export function ZipUpload({
  onLoaded,
}: {
  onLoaded: (result: FieldCollection) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blocks, setBlocks] = useState<Block[]>([]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const shp = (await import("shpjs")).default;
      const parsed = await shp(await file.arrayBuffer());
      const collection = asCollection(parsed);
      const nextBlocks: Block[] = [];

      collection.features = collection.features
        .filter((feature) => feature.geometry)
        .map((feature, index) => {
          const name = pickName(
            (feature.properties as Record<string, unknown> | null) ?? null,
            index,
          );
          const areaDka = Math.round((featureAreaM2(feature) / 1000) * 100) / 100;
          nextBlocks.push({ name, areaDka });
          return {
            ...feature,
            properties: {
              ...(feature.properties ?? {}),
              block_name: name,
              area_dka: areaDka,
            },
          };
        });

      setBlocks(nextBlocks);
      onLoaded({ geojson: collection, blocks: nextBlocks });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не успях да прочета архива.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <label className="block rounded-lg border border-dashed border-[#234237] bg-white/60 p-4">
        <span className="block text-sm">Качи ZIP с нивите (gps.shp)</span>
        <input
          className="mt-2 block w-full text-sm"
          type="file"
          accept=".zip,application/zip"
          disabled={busy}
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
      </label>
      {busy ? <p className="text-sm">Чета архива...</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {blocks.length > 0 ? (
        <div className="max-h-80 overflow-auto rounded-lg border border-black/10 bg-white/70">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[#f4f0e8]">
              <tr>
                <th className="px-3 py-2 text-left">Блок</th>
                <th className="px-3 py-2 text-right">дка</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((block, index) => (
                <tr key={`${block.name}-${index}`} className="border-t border-black/5">
                  <td className="px-3 py-2">{block.name}</td>
                  <td className="px-3 py-2 text-right">{block.areaDka.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
