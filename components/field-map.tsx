"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSON as LeafletGeoJSON, Map as LeafletMap, Marker as LeafletMarker, Polygon as LeafletPolygon, Polyline as LeafletPolyline } from "leaflet";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type FieldHit = { id: string; name: string; areaDka: number | null; localName: string | null };
type Overlap = { id: string; name: string; area_dka: number; overlap_dka: number };
type Point = { lat: number; lng: number };
type Mode = "view" | "draw" | "edit";

type Props = {
  data: GeoJSON.FeatureCollection | null;
  highlightId?: string | null;
  clientId?: string;
  onSelect?: (field: { id: string; name: string; areaDka: number | null } | null) => void;
  onChanged?: () => void;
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

function outerRing(feature: GeoJSON.Feature): Point[] {
  const geometry = feature.geometry;
  const ring = geometry?.type === "Polygon"
    ? geometry.coordinates[0]
    : geometry?.type === "MultiPolygon"
      ? geometry.coordinates[0]?.[0]
      : [];
  const points = (ring ?? []).map(([lng, lat]) => ({ lat, lng }));
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first.lat === last.lat && first.lng === last.lng) points.pop();
  }
  return points;
}

function simplify(points: Point[], max = 40) {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  return points.filter((_, index) => index % step === 0);
}

function toPolygon(points: Point[]) {
  const ring = points.map((point) => [point.lng, point.lat]);
  ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}

export function FieldMap({ data, highlightId, clientId, onSelect, onChanged }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LeafletGeoJSON | null>(null);
  const draftLine = useRef<LeafletPolyline | null>(null);
  const draftPoly = useRef<LeafletPolygon | null>(null);
  const handles = useRef<LeafletMarker[]>([]);
  const modeRef = useRef<Mode>("view");
  const pointsRef = useRef<Point[]>([]);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("view");
  const [choices, setChoices] = useState<FieldHit[]>([]);
  const [overlaps, setOverlaps] = useState<Overlap[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [pointCount, setPointCount] = useState(0);
  const [hover, setHover] = useState<{ x: number; y: number; name: string; area: string; crop: string } | null>(null);

  useEffect(() => { modeRef.current = mode; }, [mode]);

  function clearDraft() {
    draftLine.current?.remove();
    draftPoly.current?.remove();
    handles.current.forEach((marker) => marker.remove());
    draftLine.current = null;
    draftPoly.current = null;
    handles.current = [];
  }

  async function paintDraft(next: Point[], closed: boolean) {
    if (!map.current) return;
    const L = await import("leaflet");
    clearDraft();
    pointsRef.current = next;
    setPointCount(next.length);
    if (next.length === 0) return;
    if (closed && next.length >= 3) {
      draftPoly.current = L.polygon(next, { color: "#8a1c1c", weight: 2, fillOpacity: 0.2 }).addTo(map.current);
    } else {
      draftLine.current = L.polyline(next, { color: "#8a1c1c", weight: 2 }).addTo(map.current);
    }
    const icon = L.divIcon({
      className: "",
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      html: '<div style="width:14px;height:14px;border:2px solid #8a1c1c;border-radius:50%;background:#fff"></div>',
    });
    handles.current = next.map((point, index) => {
      const marker = L.marker(point, { icon, draggable: closed });
      marker.addTo(map.current!);
      if (closed) {
        marker.on("drag", () => {
          const moved = marker.getLatLng();
          const updated = pointsRef.current.map((item, itemIndex) => itemIndex === index ? { lat: moved.lat, lng: moved.lng } : item);
          pointsRef.current = updated;
          draftPoly.current?.setLatLngs(updated);
        });
      }
      return marker;
    });
  }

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
      clearDraft();
      map.current?.remove();
      map.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    const current = map.current;
    function onClick(event: { latlng: { lat: number; lng: number } }) {
      if (modeRef.current === "draw") {
        const next = [...pointsRef.current, { lat: event.latlng.lat, lng: event.latlng.lng }];
        void paintDraft(next, false);
        return;
      }
      if (modeRef.current === "edit") return;
      if (!data) return;
      const hits = data.features
        .filter((feature) => featureContains(feature, event.latlng.lat, event.latlng.lng))
        .map(asHit)
        .sort((left, right) => (left.areaDka ?? 0) - (right.areaDka ?? 0));
      if (hits.length <= 1) {
        setChoices([]);
        if (hits[0]) onSelect?.(hits[0]);
        return;
      }
      setChoices(hits);
    }
    function onMove(event: { latlng: { lat: number; lng: number }; containerPoint: { x: number; y: number } }) {
      if (modeRef.current !== "view" || !data) { setHover(null); return; }
      const hit = data.features
        .filter((feature) => featureContains(feature, event.latlng.lat, event.latlng.lng))
        .sort((left, right) => Number(left.properties?.area_dka ?? 0) - Number(right.properties?.area_dka ?? 0))[0];
      if (!hit) { setHover(null); return; }
      setHover({
        x: event.containerPoint.x,
        y: event.containerPoint.y,
        name: String(hit.properties?.local_name || hit.properties?.block_name || "Блок"),
        area: hit.properties?.area_dka == null ? "" : `${hit.properties.area_dka} дка`,
        crop: String(hit.properties?.crop || ""),
      });
    }
    function onLeave() { setHover(null); }
    current.on("click", onClick);
    current.on("mousemove", onMove);
    current.on("mouseout", onLeave);
    return () => { current.off("click", onClick); current.off("mousemove", onMove); current.off("mouseout", onLeave); };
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
          const fill = String(feature?.properties?.color || "#c4a35a");
          return {
            color: active ? "#8a1c1c" : fill,
            weight: active ? 4 : 2,
            fillColor: fill,
            fillOpacity: active ? 0.5 : 0.4,
          };
        },
      }).addTo(map.current);
      if (modeRef.current !== "view") return;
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
    return () => { cancelled = true; };
  }, [data, ready, highlightId]);

  function startDraw() {
    clearDraft();
    pointsRef.current = [];
    setPointCount(0);
    setChoices([]);
    setOverlaps([]);
    setNote("Кликай точките по границата. Поне 3.");
    setMode("draw");
  }

  function startEdit() {
    const feature = data?.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === highlightId);
    if (!feature) return;
    const ring = outerRing(feature);
    const next = simplify(ring);
    setChoices([]);
    setOverlaps([]);
    setNote(ring.length > next.length ? `Опростих от ${ring.length} на ${next.length} точки, за да се местят.` : "Мърдай точките.");
    setMode("edit");
    void paintDraft(next, true);
  }

  function cancel() {
    clearDraft();
    pointsRef.current = [];
    setPointCount(0);
    setNote("");
    setMode("view");
  }

  async function saveDrawn() {
    const supabase = getSupabaseBrowserClient();
    const current = pointsRef.current;
    if (!supabase || !clientId || current.length < 3) return;
    const name = prompt("Име на новата нива");
    if (!name) return;
    setBusy(true);
    const { data: newId, error } = await supabase.rpc("create_field", {
      p_client_id: clientId,
      p_name: name,
      p_geojson: toPolygon(current),
    });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    cancel();
    onChanged?.();
    onSelect?.({ id: String(newId), name, areaDka: null });
  }

  async function saveEdited() {
    const supabase = getSupabaseBrowserClient();
    const current = pointsRef.current;
    if (!supabase || !highlightId || current.length < 3) return;
    setBusy(true);
    const { data: area, error } = await supabase.rpc("update_field_geom", {
      p_field_id: highlightId,
      p_geojson: toPolygon(current),
    });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    cancel();
    setNote(`Нова площ: ${area} дка`);
    onChanged?.();
  }

  async function cutOut() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !highlightId) return;
    setBusy(true);
    const { data: rows, error } = await supabase.rpc("overlapping_fields", { p_field_id: highlightId });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    const list = (rows ?? []) as Overlap[];
    if (list.length === 0) { setNote("Няма външна нива, която реално покрива тази."); return; }
    setChoices([]);
    setOverlaps(list);
  }

  async function applyCut(outer: Overlap) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !highlightId) return;
    const inner = data?.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === highlightId);
    if (!confirm(`Да махна ${inner?.properties?.block_name ?? "тази нива"} от ${outer.name}? Декарите няма да се броят два пъти.`)) return;
    setBusy(true);
    const { data: area, error } = await supabase.rpc("cut_field", { p_outer_id: outer.id, p_inner_id: highlightId });
    setBusy(false);
    setOverlaps([]);
    if (error) { setNote(error.message); return; }
    setNote(`${outer.name} остана ${area} дка.`);
    onChanged?.();
  }

  async function removeField() {
    const supabase = getSupabaseBrowserClient();
    const feature = data?.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === highlightId);
    if (!supabase || !highlightId || !feature) return;
    const name = String(feature.properties?.block_name ?? "тази нива");
    if (!confirm(`Да изтрия ${name}? Обработките и визитите ще се изтрият с нея.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc("delete_field", { p_field_id: highlightId });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    setNote(`${name} е изтрита.`);
    onSelect?.(null);
    onChanged?.();
  }

  return (
    <div className="relative">
      <div className="absolute left-14 top-3 z-[500] flex max-w-[calc(100%-4.5rem)] flex-wrap gap-2">
        {mode === "view" ? (
          <>
            <button className="rounded bg-white px-2 py-1 text-xs shadow" type="button" onClick={startDraw}>Нова нива</button>
            {highlightId ? <button className="rounded bg-white px-2 py-1 text-xs shadow" type="button" onClick={startEdit}>Граници</button> : null}
            {highlightId ? <button className="rounded bg-white px-2 py-1 text-xs shadow" type="button" disabled={busy} onClick={() => void cutOut()}>Изрежи</button> : null}
            {highlightId ? <button className="rounded bg-white px-2 py-1 text-xs text-red-700 shadow" type="button" disabled={busy} onClick={() => void removeField()}>Изтрий</button> : null}
          </>
        ) : (
          <>
            <button className="rounded bg-[#234237] px-2 py-1 text-xs text-white shadow" type="button" disabled={busy || pointCount < 3} onClick={() => void (mode === "draw" ? saveDrawn() : saveEdited())}>Запази</button>
            <button className="rounded bg-white px-2 py-1 text-xs shadow" type="button" onClick={cancel}>Откажи</button>
          </>
        )}
      </div>
      {note ? <p className="absolute bottom-3 left-14 z-[500] max-w-xs rounded bg-white/90 px-2 py-1 text-xs shadow">{note}</p> : null}
      <div ref={host} className="h-72 w-full rounded-lg border border-black/10 sm:h-[32rem]" />
      {hover && mode === "view" ? (
        <div className="pointer-events-none absolute z-[500] rounded bg-white/95 px-2 py-1 text-xs shadow" style={{ left: hover.x + 12, top: hover.y + 12 }}>
          <div className="font-medium">{hover.name}</div>
          <div className="text-black/60">{[hover.area, hover.crop].filter(Boolean).join(" · ")}</div>
        </div>
      ) : null}
      {overlaps.length > 0 ? (
        <div className="absolute right-3 top-3 z-[500] w-60 rounded-lg border border-black/10 bg-white p-2 text-sm shadow">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs text-black/50">От коя да изрежа?</span>
            <button className="text-xs underline" type="button" onClick={() => setOverlaps([])}>Затвори</button>
          </div>
          <ul>
            {overlaps.map((item) => (
              <li key={item.id}>
                <button className="w-full rounded px-2 py-1 text-left hover:bg-black/5" type="button" onClick={() => void applyCut(item)}>
                  <span className="font-medium">{item.name}</span>
                  <span className="block text-xs text-black/50">{item.area_dka} дка · общи {item.overlap_dka}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {choices.length > 1 && mode === "view" && overlaps.length === 0 ? (
        <div className="absolute right-3 top-3 z-[500] w-56 rounded-lg border border-black/10 bg-white p-2 text-sm shadow">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs text-black/50">Коя нива?</span>
            <button className="text-xs underline" type="button" onClick={() => setChoices([])}>Затвори</button>
          </div>
          <ul>
            {choices.map((hit) => (
              <li key={hit.id}>
                <button className="w-full rounded px-2 py-1 text-left hover:bg-black/5" type="button" onClick={() => { onSelect?.(hit); setChoices([]); }}>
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
