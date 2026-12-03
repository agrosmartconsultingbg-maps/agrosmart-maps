"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMap } from "leaflet";

export function FieldMap() {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function mount() {
      const L = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !host.current || map.current) return;

      map.current = L.map(host.current, {
        center: [42.68, 26.33],
        zoom: 8,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
      }).addTo(map.current);
    }

    void mount();

    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  return <div ref={host} className="h-[32rem] w-full rounded-lg border border-black/10" />;
}
