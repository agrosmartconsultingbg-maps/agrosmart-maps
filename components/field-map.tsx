"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSON as LeafletGeoJSON, Map as LeafletMap } from "leaflet";

type Props = {
  data: GeoJSON.FeatureCollection | null;
  onSelect?: (field: { id: string; name: string; areaDka: number | null }) => void;
};

export function FieldMap({ data, onSelect }: Props) {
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
        style: { color: "#234237", weight: 2, fillColor: "#c4a35a", fillOpacity: 0.35 },
        onEachFeature(feature, featureLayer) {
          const name = feature.properties?.block_name ?? "Блок";
          const area = feature.properties?.area_dka;
          featureLayer.bindPopup(`<strong>${name}</strong>${area ? `<br>${area} дка` : ""}`);
          featureLayer.on("click", () => {
            onSelect?.({
              id: String(feature.properties?.field_id ?? feature.id ?? ""),
              name: String(name),
              areaDka: area == null ? null : Number(area),
            });
          });
        },
      }).addTo(map.current);
      map.current.fitBounds(layer.current.getBounds(), { padding: [24, 24] });
    }
    void draw();
    return () => {
      cancelled = true;
    };
  }, [data, ready, onSelect]);

  return <div ref={host} className="h-[32rem] w-full rounded-lg border border-black/10" />;
}
