"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSON as LeafletGeoJSON, Map as LeafletMap } from "leaflet";

type FieldHit = { id: string; name: string; areaDka: number | null; localName: string | null };

type Props = {
  data: GeoJSON.FeatureCollection | null;
  highlightId?: string | null;
  onSelect?: (field: { id: string; name: string; areaDka: number | null }) => void;
};

function ringContains(ring: number[][], lat: number, lng: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const crosses = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 0.0000001) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function featureContains(feature: GeoJSON.Feature, lat: number, lng: number) {
  const geometry = feature.geometry;
  if (!geometry) return false;
  if (geometry.type === "Polygon") {
    if (!ringContains(geometry.coordinates[0], lat, lng)) return false;
    return !geometry.coordinates.slice(1).some((ring) => ringContains(ring, lat, lng));
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.some((polygon) => {
      if (!ringContains(polygon[0], lat, lng)) return false;
      return !polygon.slice(1).some((ring) => ringContains(ring, lat, lng));
    });
  }
  return false;
}

function asHit(feature: GeoJSON.Feature): FieldHit {
  return {
    id: String(feature.properties?.field_id ?? feature.id ?? ""),
    name: String(feature.properties?.block_name ?? "Блок"),
    areaDka: feature.properties?.area_dka == null ? null : Number(feature.properties.area_dka),
    localName: feature.properties?.local_name ? String(feature.properties.local_name) : null,
  };
}

export function FieldMap({ data, highlightId, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LeafletGeoJSON | null>(null);
  const [ready, setReady] = useState(false);
  const [choices, setChoices] = useState<FieldHit[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function mount() {
      const L = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !host.current || map.current) return;
      map.current = L.map(host.current, { center: [42.68, 26.33], zoom: 8 });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
      }).addTo(map.current);
      setReady(true);
    }
    void mount();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    const current = map.current;
    function onClick(event: { latlng: { lat: number; lng: number } }) {
      if (!data) return;
      const hits = data.features
        .filter((feature) => featureContains(feature, event.latlng.lat, event.latlng.lng))
        .map(asHit)
        .sort((left, right) => (left.areaDka ?? 0) - (right.areaDka ?? 0));
      if (hits.length === 0) {
        setChoices([]);
        return;
      }
      if (hits.length === 1) {
        setChoices([]);
        onSelect?.(hits[0]);
        return;
      }
      setChoices(hits);
    }
    current.on("click", onClick);
    return () => {
      current.off("click", onClick);
    };
  }, [data, ready, onSelect]);

  useEffect(() => {
    if (!ready || !map.current) return;
    let cancelled = false;
    async function draw() {
      if (!map.current) return;
      const L = await import("leaflet");
      if (cancelled || !map.current) return;
      layer.current?.remove();
      layer.current = null;
      if (!data || data.features.length === 0) return;
      const ordered = [...data.features].sort(
        (left, right) => Number(right.properties?.area_dka ?? 0) - Number(left.properties?.area_dka ?? 0),
      );
      const collection: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: ordered };
      layer.current = L.geoJSON(collection, {
        interactive: false,
        style(feature) {
          const id = String(feature?.properties?.field_id ?? feature?.id ?? "");
          const active = highlightId && id === highlightId;
          return {
            color: active ? "#8a1c1c" : "#234237",
            weight: active ? 4 : 2,
            fillColor: active ? "#e6c36a" : "#c4a35a",
            fillOpacity: 0.28,
          };
        },
      }).addTo(map.current);
      const target = highlightId
        ? data.features.find((feature) => String(feature.properties?.field_id ?? feature.id ?? "") === highlightId)
        : null;
      if (target) {
        const bounds = L.geoJSON(target).getBounds();
        if (bounds.isValid()) map.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
      } else {
        map.current.fitBounds(layer.current.getBounds(), { padding: [24, 24] });
      }
    }
    void draw();
    return () => {
      cancelled = true;
    };
  }, [data, ready, highlightId]);

  return (
    <div className="relative">
      <div ref={host} className="h-72 w-full rounded-lg border border-black/10 sm:h-[32rem]" />
      {choices.length > 1 ? (
        <div className="absolute left-3 top-3 z-[500] w-56 rounded-lg border border-black/10 bg-white p-2 text-sm shadow">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs text-black/60">Коя нива?</span>
            <button className="text-xs underline" type="button" onClick={() => setChoices([])}>Затвори</button>
          </div>
          <ul>
            {choices.map((hit) => (
              <li key={hit.id}>
                <button
                  className="w-full rounded px-2 py-1 text-left hover:bg-black/5"
                  type="button"
                  onClick={() => {
                    onSelect?.(hit);
                    setChoices([]);
                  }}
                >
                  <span className="font-medium">{hit.localName || hit.name}</span>
                  <span className="block text-xs text-black/50">{hit.name} · {hit.areaDka ?? "?"} дка</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
