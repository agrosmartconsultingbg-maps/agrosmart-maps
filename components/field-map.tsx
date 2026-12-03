"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSON as LeafletGeoJSON, Map as LeafletMap } from "leaflet";

type Props = {
  data: GeoJSON.FeatureCollection | null;
  highlightId?: string | null;
  onSelect?: (field: { id: string; name: string; areaDka: number | null }) => void;
};

export function FieldMap({ data, highlightId, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LeafletGeoJSON | null>(null);
  const [ready, setReady] = useState(false);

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
    let cancelled = false;
    async function draw() {
      if (!map.current) return;
      const L = await import("leaflet");
      if (cancelled || !map.current) return;
      layer.current?.remove();
      layer.current = null;
      if (!data || data.features.length === 0) return;
      layer.current = L.geoJSON(data, {
        style(feature) {
          const id = String(feature?.properties?.field_id ?? feature?.id ?? "");
          const active = highlightId && id === highlightId;
          return {
            color: active ? "#8a1c1c" : "#234237",
            weight: active ? 4 : 2,
            fillColor: active ? "#e6c36a" : "#c4a35a",
            fillOpacity: 0.35,
          };
        },
        onEachFeature(feature, featureLayer) {
          const name = feature.properties?.block_name ?? "Блок";
          const localName = feature.properties?.local_name;
          const area = feature.properties?.area_dka;
          const crop = feature.properties?.crop;
          const season = feature.properties?.crop_season;
          featureLayer.bindPopup(
            `<strong>${name}</strong>${localName ? `<br>${localName}` : ""}${area ? `<br>${area} дка` : ""}${crop ? `<br>${crop}${season ? ` · ${season}` : ""}` : ""}`,
          );
          featureLayer.on("click", () => {
            onSelect?.({
              id: String(feature.properties?.field_id ?? feature.id ?? ""),
              name: String(name),
              areaDka: area == null ? null : Number(area),
            });
          });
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
  }, [data, ready, onSelect, highlightId]);

  return <div ref={host} className="h-72 w-full rounded-lg border border-black/10 sm:h-[32rem]" />;
}
