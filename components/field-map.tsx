"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSON as LeafletGeoJSON, LayerGroup as LeafletLayerGroup, Map as LeafletMap, Marker as LeafletMarker, Polygon as LeafletPolygon, Polyline as LeafletPolyline } from "leaflet";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { online, queueJob } from "@/lib/offline";
import { LocateFixed, Minus, Plus, SlidersHorizontal, X } from "lucide-react";

type FieldHit = { id: string; name: string; areaDka: number | null; localName: string | null };
type Overlap = { id: string; name: string; area_dka: number; overlap_dka: number };
type Point = { lat: number; lng: number };
type Mode = "view" | "draw" | "edit" | "poi" | "measure" | "area";
type Poi = { id: string; field_id: string; kind: string; label: string | null; lat: number; lng: number };
const KINDS = ["Камък", "Проблемна зона", "Вход", "Друго"];

function escapeHtml(value: string) {
  return value
    .split("&").join("&" + "amp;")
    .split("<").join("&" + "lt;")
    .split(">").join("&" + "gt;")
    .split('"').join("&" + "quot;")
    .split("'").join("&#" + "39;");
}

function ringCentroid(ring: number[][]): [number, number] | null {
  if (!ring.length) return null;
  let lat = 0;
  let lng = 0;
  for (const point of ring) {
    lng += point[0];
    lat += point[1];
  }
  return [lat / ring.length, lng / ring.length];
}

function featureCentroid(feature: GeoJSON.Feature): [number, number] | null {
  const geometry = feature.geometry;
  if (!geometry) return null;
  if (geometry.type === "Polygon") return ringCentroid(geometry.coordinates[0] ?? []);
  if (geometry.type === "MultiPolygon") {
    const ring = geometry.coordinates
      .map((part) => part[0] ?? [])
      .sort((left, right) => right.length - left.length)[0];
    return ring ? ringCentroid(ring) : null;
  }
  return null;
}

function fieldLabel(feature: GeoJSON.Feature, full: boolean) {
  const block = String(feature.properties?.block_name ?? "Блок");
  const local = String(feature.properties?.local_name ?? "").trim();
  const dka = feature.properties?.area_dka == null ? "" : `${feature.properties.area_dka} дка`;
  const crop = String(feature.properties?.crop ?? "").trim() || "Неопределено";
  const localLine = full && local && local !== block ? `<div class="field-label-local">${escapeHtml(local)}</div>` : "";
  const meta = full ? `<div class="field-label-meta">${escapeHtml([dka, crop].filter(Boolean).join(" · "))}</div>` : "";
  return `<div class="field-label-box"><div class="field-label-num">${escapeHtml(block)}</div>${localLine}${meta}</div>`;
}

function featureSpan(feature: GeoJSON.Feature) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let any = false;
  const walk = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (coords.length >= 2 && typeof coords[0] === "number" && typeof coords[1] === "number") {
      any = true;
      const lng = coords[0];
      const lat = coords[1];
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      return;
    }
    for (const part of coords) walk(part);
  };
  const geometry = feature.geometry;
  if (geometry && "coordinates" in geometry) walk(geometry.coordinates);
  if (!any) return null;
  return { minLat, maxLat, minLng, maxLng };
}

function boxesHit(
  left: { x: number; y: number; w: number; h: number },
  right: { x: number; y: number; w: number; h: number },
) {
  return left.x < right.x + right.w && left.x + left.w > right.x && left.y < right.y + right.h && left.y + left.h > right.y;
}


type Props = {
  data: GeoJSON.FeatureCollection | null;
  highlightId?: string | null;
  clientId?: string;
  tall?: boolean;
  floating?: boolean;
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

function ringPoints(ring: number[][]): Point[] {
  const points = (ring ?? []).map(([lng, lat]) => ({ lat, lng }));
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first.lat === last.lat && first.lng === last.lng) points.pop();
  }
  return points;
}

function outerRing(feature: GeoJSON.Feature): Point[] {
  const geometry = feature.geometry;
  const ring = geometry?.type === "Polygon"
    ? geometry.coordinates[0]
    : geometry?.type === "MultiPolygon"
      ? geometry.coordinates[0]?.[0]
      : [];
  return ringPoints(ring as number[][]);
}

function allRings(feature: GeoJSON.Feature): Point[][] {
  const geometry = feature.geometry;
  if (geometry?.type === "Polygon") return [ringPoints(geometry.coordinates[0] as number[][])];
  if (geometry?.type === "MultiPolygon") return geometry.coordinates.map((part) => ringPoints(part[0] as number[][])).filter((ring) => ring.length >= 3);
  return [];
}

function turn(a: Point, b: Point, c: Point) {
  const ab = Math.atan2(b.lat - a.lat, b.lng - a.lng);
  const bc = Math.atan2(c.lat - b.lat, c.lng - b.lng);
  let delta = Math.abs(bc - ab);
  if (delta > Math.PI) delta = 2 * Math.PI - delta;
  return delta;
}

function simplify(points: Point[], max = 80) {
  if (points.length <= max) return points;
  const corners = new Set<number>();
  points.forEach((point, index) => {
    const prev = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    if (turn(prev, point, next) > 0.35) corners.add(index);
  });
  const step = Math.ceil(points.length / Math.max(1, max - corners.size));
  return points.filter((_, index) => corners.has(index) || index % step === 0);
}

function edgeLength(a: Point, b: Point) {
  return Math.hypot(b.lng - a.lng, b.lat - a.lat);
}

function metersBetween(a: Point, b: Point) {
  const earth = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pathMeters(points: Point[]) {
  return points.slice(1).reduce((sum, point, index) => sum + metersBetween(points[index], point), 0);
}

function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} м`;
  return `${(meters / 1000).toFixed(2)} км`;
}

function ringAreaDka(points: Point[]) {
  if (points.length < 3) return 0;
  const lat0 = points.reduce((sum, point) => sum + point.lat, 0) / points.length;
  const metersLat = 111320;
  const metersLng = 111320 * Math.cos((lat0 * Math.PI) / 180);
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % points.length];
    area += start.lng * metersLng * end.lat * metersLat - end.lng * metersLng * start.lat * metersLat;
  }
  return Math.abs(area) / 2 / 1000;
}

function formatDka(value: number) {
  return value < 10 ? value.toFixed(2) : String(Math.round(value * 10) / 10);
}

function withMidpoints(points: Point[]) {
  if (points.length < 3) return points;
  const lengths = points.map((point, index) => edgeLength(point, points[(index + 1) % points.length]));
  const sorted = [...lengths].sort((left, right) => left - right);
  const typical = sorted[Math.floor(sorted.length / 2)] || 0;
  const next: Point[] = [];
  points.forEach((point, index) => {
    const end = points[(index + 1) % points.length];
    next.push(point);
    if (lengths[index] > typical * 2.5) {
      next.push({ lat: (point.lat + end.lat) / 2, lng: (point.lng + end.lng) / 2 });
    }
  });
  return next;
}

function nearestEdge(points: Point[], at: Point) {
  let best = 0;
  let bestDist = Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const dx = b.lng - a.lng;
    const dy = b.lat - a.lat;
    const len = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((at.lng - a.lng) * dx + (at.lat - a.lat) * dy) / len));
    const px = a.lng + t * dx;
    const py = a.lat + t * dy;
    const dist = (at.lng - px) ** 2 + (at.lat - py) ** 2;
    if (dist < bestDist) { bestDist = dist; best = index; }
  }
  return best;
}

function toPolygon(points: Point[]) {
  const ring = points.map((point) => [point.lng, point.lat]);
  ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}

function toGeometry(parts: Point[][]) {
  const rings = parts.filter((part) => part.length >= 3).map((part) => {
    const ring = part.map((point) => [point.lng, point.lat]);
    ring.push(ring[0]);
    return [ring];
  });
  if (rings.length <= 1) return { type: "Polygon", coordinates: rings[0] ?? [[]] };
  return { type: "MultiPolygon", coordinates: rings };
}

function cornerHandles(points: Point[]) {
  if (points.length <= 12) return points.map((_, index) => index);
  const handles: number[] = [];
  points.forEach((point, index) => {
    const prev = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    if (turn(prev, point, next) > 0.25) handles.push(index);
  });
  return handles.length > 0 ? handles : points.map((_, index) => index);
}

export function FieldMap({ data, highlightId, clientId, tall, floating, onSelect, onChanged }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LeafletGeoJSON | null>(null);
  const labelLayer = useRef<LeafletLayerGroup | null>(null);
  const cleanupZoom = useRef<(() => void) | null>(null);
  const draftLine = useRef<LeafletPolyline | null>(null);
  const draftPoly = useRef<LeafletPolygon | null>(null);
  const partPolys = useRef<LeafletPolygon[]>([]);
  const handles = useRef<LeafletMarker[]>([]);
  const modeRef = useRef<Mode>("view");
  const pointsRef = useRef<Point[]>([]);
  const partsRef = useRef<Point[][]>([]);
  const historyRef = useRef<Point[][]>([]);
  const lastGeom = useRef<{ id: string; points: Point[] } | null>(null);
  const cutSnapshot = useRef<{ id: string; geojson: GeoJSON.Geometry }[]>([]);
  const poiLayer = useRef<{ remove: () => void }[]>([]);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("view");
  const [choices, setChoices] = useState<FieldHit[]>([]);
  const [overlaps, setOverlaps] = useState<Overlap[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [pointCount, setPointCount] = useState(0);
  const [hover, setHover] = useState<{ x: number; y: number; name: string; area: string; crop: string } | null>(null);
  const [pois, setPois] = useState<Poi[]>([]);
  const [pendingPoi, setPendingPoi] = useState<Point | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRestore, setCanRestore] = useState(false);
  const [tools, setTools] = useState(false);
  const [distance, setDistance] = useState(0);
  const [area, setArea] = useState(0);

  useEffect(() => { modeRef.current = mode; }, [mode]);

  function remember() {
    historyRef.current.push(pointsRef.current.map((point) => ({ ...point })));
    setCanUndo(true);
  }

  function clearDraft() {
    draftLine.current?.remove();
    draftPoly.current?.remove();
    partPolys.current.forEach((poly) => poly.remove());
    handles.current.forEach((marker) => marker.remove());
    draftLine.current = null;
    draftPoly.current = null;
    partPolys.current = [];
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
      draftPoly.current = L.polygon(next, { color: "#8a1c1c", weight: 2, fillOpacity: 0.15 }).addTo(map.current);
      draftPoly.current.on("click", (event) => {
        if (event.originalEvent) L.DomEvent.stop(event.originalEvent);
        const at = { lat: event.latlng.lat, lng: event.latlng.lng };
        const edge = nearestEdge(pointsRef.current, at);
        const inserted = [...pointsRef.current];
        inserted.splice(edge + 1, 0, at);
        historyRef.current.push(pointsRef.current.map((point) => ({ ...point })));
        setCanUndo(true);
        if (modeRef.current === "area") {
          setArea(ringAreaDka(inserted));
          setDistance(pathMeters([...inserted, inserted[0]]));
        }
        void paintDraft(inserted, true);
      });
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
        marker.on("dragstart", remember);
        marker.on("drag", () => {
          const moved = marker.getLatLng();
          const updated = pointsRef.current.map((item, itemIndex) => itemIndex === index ? { lat: moved.lat, lng: moved.lng } : item);
          pointsRef.current = updated;
          draftPoly.current?.setLatLngs(updated);
          if (modeRef.current === "area") {
            setArea(ringAreaDka(updated));
            setDistance(pathMeters([...updated, updated[0]]));
          }
        });
      }
      return marker;
    });
  }

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    async function mount() {
      const L = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !host.current || map.current) return;
      map.current = L.map(host.current, { center: [42.68, 26.33], zoom: 8, maxZoom: 19, zoomControl: false });
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        attribution: "Tiles &copy; Esri",
        maxZoom: 19,
      }).addTo(map.current);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
      }).addTo(map.current);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
      }).addTo(map.current);
      setReady(true);
      observer = new ResizeObserver(() => map.current?.invalidateSize());
      observer.observe(host.current);
      setTimeout(() => map.current?.invalidateSize(), 150);
    }
    void mount();
    return () => {
      cancelled = true;
      observer?.disconnect();
      clearDraft();
      map.current?.remove();
      map.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => { if (ready) void loadPois(); }, [ready, clientId, data]);

  useEffect(() => {
    if (!ready || !map.current) return;
    let cancelled = false;
    async function paintPois() {
      if (!map.current) return;
      const L = await import("leaflet");
      if (cancelled || !map.current) return;
      poiLayer.current.forEach((marker) => marker.remove());
      const colors: Record<string, string> = { "Камък": "#6b7280", "Проблемна зона": "#8a1c1c", "Вход": "#234237", "Друго": "#3b82f6" };
      poiLayer.current = pois.map((poi) => {
        const marker = L.circleMarker([poi.lat, poi.lng], { radius: 7, color: colors[poi.kind] || "#234237", fillColor: colors[poi.kind] || "#234237", fillOpacity: 0.9 });
        marker.bindTooltip(`${poi.kind}${poi.label ? ` · ${poi.label}` : ""}`);
        marker.on("click", () => void removePoi(poi.id));
        marker.addTo(map.current!);
        return marker;
      });
    }
    void paintPois();
    return () => { cancelled = true; };
  }, [pois, ready]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const current = map.current;
    function onClick(event: { latlng: { lat: number; lng: number } }) {
      if (modeRef.current === "draw" || modeRef.current === "measure" || modeRef.current === "area") {
        remember();
        const next = [...pointsRef.current, { lat: event.latlng.lat, lng: event.latlng.lng }];
        const closed = modeRef.current === "area" && next.length >= 3;
        if (modeRef.current === "measure") setDistance(pathMeters(next));
        if (modeRef.current === "area") {
          setArea(ringAreaDka(next));
          setDistance(pathMeters(closed ? [...next, next[0]] : next));
        }
        void paintDraft(next, closed);
        return;
      }
      if (modeRef.current === "poi") {
        setPendingPoi({ lat: event.latlng.lat, lng: event.latlng.lng });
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
        if (hits[0]?.id) onSelect?.(hits[0]);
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
      labelLayer.current?.remove();
      labelLayer.current = null;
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
        color: active ? "#ffb020" : "#ffffff",
        weight: active ? 4 : 1.5,
            fillColor: fill,
            fillOpacity: active ? 0.55 : 0.42,
          };
        },
      }).addTo(map.current);
      const labels = L.layerGroup();
      const placeLabels = () => {
        if (!map.current) return;
        const mapNow = map.current;
        const zoom = mapNow.getZoom();
        const view = mapNow.getSize();
        labels.clearLayers();
        const placed: { x: number; y: number; w: number; h: number }[] = [];
        const ranked = [...ordered].sort((left, right) => {
          const leftId = String(left.properties?.field_id ?? left.id ?? "");
          const rightId = String(right.properties?.field_id ?? right.id ?? "");
          if (highlightId && leftId === highlightId) return -1;
          if (highlightId && rightId === highlightId) return 1;
          return Number(right.properties?.area_dka ?? 0) - Number(left.properties?.area_dka ?? 0);
        });
        for (const feature of ranked) {
          const center = featureCentroid(feature);
          const span = featureSpan(feature);
          if (!center || !span) continue;
          const point = mapNow.latLngToContainerPoint(center);
          if (point.x < -48 || point.y < -48 || point.x > view.x + 48 || point.y > view.y + 48) continue;
          const northWest = mapNow.latLngToContainerPoint([span.maxLat, span.minLng]);
          const southEast = mapNow.latLngToContainerPoint([span.minLat, span.maxLng]);
          const width = Math.abs(southEast.x - northWest.x);
          const height = Math.abs(southEast.y - northWest.y);
          const id = String(feature.properties?.field_id ?? feature.id ?? "");
          const active = Boolean(highlightId && id === highlightId);
          if (!active && width < 36 && height < 28) continue;
          const full = active || (zoom >= 15 && width >= 80 && height >= 52);
          const box = full ? { w: 100, h: 56 } : { w: 34, h: 34 };
          const rect = { x: point.x - box.w / 2, y: point.y - box.h / 2, w: box.w, h: box.h };
          if (!active && placed.some((other) => boxesHit(rect, other))) continue;
          placed.push(rect);
          const icon = L.divIcon({
            className: "field-label-icon",
            html: fieldLabel(feature, full),
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          });
          L.marker(center, { icon, interactive: false, keyboard: false }).addTo(labels);
        }
      };
      placeLabels();
      labels.addTo(map.current);
      labelLayer.current = labels;
      const onMove = () => placeLabels();
      map.current.on("zoomend", onMove);
      map.current.on("moveend", onMove);
      const currentMap = map.current;
      const previousCleanup = cleanupZoom.current;
      previousCleanup?.();
      cleanupZoom.current = () => {
        currentMap.off("zoomend", onMove);
        currentMap.off("moveend", onMove);
      };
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
    return () => {
      cancelled = true;
      cleanupZoom.current?.();
      cleanupZoom.current = null;
    };
  }, [data, ready, highlightId]);

  function undo() {
    const previous = historyRef.current.pop();
    setCanUndo(historyRef.current.length > 0);
    if (!previous) return;
    if (modeRef.current === "measure") setDistance(pathMeters(previous));
    if (modeRef.current === "area") {
      setArea(ringAreaDka(previous));
      setDistance(pathMeters(previous.length >= 3 ? [...previous, previous[0]] : previous));
    }
    void paintDraft(previous, modeRef.current === "edit" || (modeRef.current === "area" && previous.length >= 3));
  }

  function startMeasure() {
    clearDraft();
    historyRef.current = [];
    setCanUndo(false);
    pointsRef.current = [];
    setPointCount(0);
    setDistance(0);
    setChoices([]);
    setOverlaps([]);
    setNote("Кликай точките. Дължината се пише отгоре.");
    setMode("measure");
  }

  function startArea() {
    clearDraft();
    historyRef.current = [];
    setCanUndo(false);
    pointsRef.current = [];
    setPointCount(0);
    setDistance(0);
    setArea(0);
    setChoices([]);
    setOverlaps([]);
    setNote("Кликай границата. Площта се пише отгоре и не се записва.");
    setMode("area");
  }

  function startDraw() {
    clearDraft();
    historyRef.current = [];
    setCanUndo(false);
    pointsRef.current = [];
    setPointCount(0);
    setChoices([]);
    setOverlaps([]);
    setNote("Кликай точките по границата. Поне 3.");
    setMode("draw");
  }

  async function paintParts() {
    if (!map.current) return;
    const L = await import("leaflet");
    clearDraft();
    const parts = partsRef.current;
    pointsRef.current = parts.flat();
    setPointCount(pointsRef.current.length);
    partPolys.current = parts.filter((part) => part.length >= 3).map((part) => L.polygon(part, { color: "#8a1c1c", weight: 2, fillOpacity: 0.12 }).addTo(map.current!));
    draftPoly.current = partPolys.current[0] ?? null;
    const icon = L.divIcon({
      className: "",
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      html: '<div style="width:14px;height:14px;border:2px solid #8a1c1c;border-radius:50%;background:#fff"></div>',
    });
    handles.current = [];
    parts.forEach((part, partIndex) => {
      cornerHandles(part).forEach((index) => {
        const marker = L.marker(part[index], { icon, draggable: true });
        marker.addTo(map.current!);
        marker.on("dragstart", remember);
        marker.on("drag", () => {
          const moved = marker.getLatLng();
          partsRef.current[partIndex][index] = { lat: moved.lat, lng: moved.lng };
          pointsRef.current = partsRef.current.flat();
          partPolys.current[partIndex]?.setLatLngs(partsRef.current[partIndex]);
        });
        handles.current.push(marker);
      });
    });
  }

  function startEdit() {
    const feature = data?.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === highlightId);
    if (!feature) return;
    const rings = allRings(feature);
    partsRef.current = rings.map((ring) => ring.map((point) => ({ ...point })));
    setChoices([]);
    setOverlaps([]);
    setNote(rings.length > 1 ? `Точната граница от файла. Блокът е от ${rings.length} парчета.` : "Точната граница от файла. Мърдай ъглите.");
    historyRef.current = [];
    setCanUndo(false);
    setMode("edit");
    void paintParts();
  }

  function startPoi() {
    setChoices([]);
    setOverlaps([]);
    setNote("Кликни къде да сложа точката.");
    setMode("poi");
  }

  function cancel() {
    clearDraft();
    historyRef.current = [];
    setCanUndo(false);
    setPendingPoi(null);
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
    const previous = data?.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === highlightId);
    if (previous) { lastGeom.current = { id: highlightId, points: outerRing(previous) }; setCanRestore(true); }
    if (!online()) {
      queueJob({ fn: "update_field_geom", args: { p_field_id: highlightId, p_geojson: toGeometry(partsRef.current.length ? partsRef.current : [current]) } });
      setBusy(false);
      cancel();
      setNote("Офлайн. Промяната чака връзка.");
      return;
    }
    const { data: area, error } = await supabase.rpc("update_field_geom", {
      p_field_id: highlightId,
      p_geojson: toGeometry(partsRef.current.length ? partsRef.current : [current]),
    });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    cancel();
    setNote(`Нова площ: ${area} дка`);
    onChanged?.();
  }

  function snapshotCut(ids: string[]) {
    cutSnapshot.current = (data?.features ?? [])
      .filter((feature) => ids.includes(String(feature.properties?.field_id ?? feature.id ?? "")))
      .map((feature) => ({ id: String(feature.properties?.field_id ?? feature.id ?? ""), geojson: feature.geometry as GeoJSON.Geometry }))
      .filter((item) => item.id && item.geojson);
    setCanRestore(cutSnapshot.current.length > 0);
  }

  async function undoCut() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    if (cutSnapshot.current.length > 0) {
      for (const item of cutSnapshot.current) {
        const { error } = await supabase.rpc("update_field_geom", { p_field_id: item.id, p_geojson: item.geojson });
        if (error) { setBusy(false); setNote(error.message); return; }
      }
      cutSnapshot.current = [];
      setCanRestore(false);
      setBusy(false);
      setNote("Изрязването е върнато.");
      onChanged?.();
      return;
    }
    if (!highlightId) { setBusy(false); setNote("Кликни нивата, която изряза, и пак Назад."); return; }
    if (!confirm("Да върна тази нива в блоковете, от които е изрязана?")) { setBusy(false); return; }
    const { data: count, error } = await supabase.rpc("undo_cut", { p_inner_id: highlightId });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    setNote(count ? `Върнах в ${count} блока.` : "Няма какво да върна. Кликни изрязаната нива.");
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

  async function cutAll() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !highlightId || overlaps.length === 0) return;
    if (!confirm(`Да изрежа тази нива от ${overlaps.length} застъпени блока? Декарите няма да се броят два пъти.`)) return;
    snapshotCut(overlaps.map((item) => item.id));
    setBusy(true);
    const { data: count, error } = await supabase.rpc("cut_from_all", { p_inner_id: highlightId });
    setBusy(false);
    setOverlaps([]);
    if (error) { setNote(error.message); return; }
    setNote(`Изрежах от ${count} блока.`);
    onChanged?.();
  }

  async function applyCut(outer: Overlap) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !highlightId) return;
    const inner = data?.features.find((item) => String(item.properties?.field_id ?? item.id ?? "") === highlightId);
    if (!confirm(`Да махна ${inner?.properties?.block_name ?? "тази нива"} от ${outer.name}? Декарите няма да се броят два пъти.`)) return;
    snapshotCut([outer.id]);
    setBusy(true);
    const { data: area, error } = await supabase.rpc("cut_field", { p_outer_id: outer.id, p_inner_id: highlightId });
    setBusy(false);
    setOverlaps([]);
    if (error) { setNote(error.message); return; }
    setNote(`${outer.name} остана ${area} дка.`);
    onChanged?.();
  }

  async function restoreGeom() {
    const previous = lastGeom.current;
    const supabase = getSupabaseBrowserClient();
    if (!previous || !supabase) return;
    setBusy(true);
    const { error } = await supabase.rpc("update_field_geom", { p_field_id: previous.id, p_geojson: toPolygon(previous.points) });
    setBusy(false);
    if (error) { setNote(error.message); return; }
    lastGeom.current = null;
    setCanRestore(false);
    setNote("Границите са върнати.");
    onChanged?.();
  }

  async function placePoi(kind: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !highlightId || !pendingPoi) return;
    const label = prompt("Бележка", kind) ?? kind;
    setBusy(true);
    if (!online()) {
      queueJob({ fn: "add_field_point", args: { p_field_id: highlightId, p_kind: kind, p_label: label, p_lat: pendingPoi.lat, p_lng: pendingPoi.lng } });
      setBusy(false);
      setPendingPoi(null);
      setNote("Офлайн. Точката чака връзка.");
      return;
    }
    const { error } = await supabase.rpc("add_field_point", {
      p_field_id: highlightId,
      p_kind: kind,
      p_label: label,
      p_lat: pendingPoi.lat,
      p_lng: pendingPoi.lng,
    });
    setBusy(false);
    setPendingPoi(null);
    if (error) { setNote(error.message); return; }
    setNote("Точката е сложена.");
    await loadPois();
  }

  async function loadPois() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data: rows } = await supabase.rpc("field_points", { p_client_id: clientId || null });
    setPois((rows ?? []) as Poi[]);
  }

  async function removePoi(id: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !confirm("Да махна тази точка?")) return;
    const { error } = await supabase.rpc("delete_field_point", { p_id: id });
    if (error) { setNote(error.message); return; }
    await loadPois();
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

  function fitAll() {
    if (layer.current) map.current?.fitBounds(layer.current.getBounds(), { padding: [24, 24] });
  }

  const controlsTop = floating
    ? (mode === "view" ? "top-[calc(4.75rem+env(safe-area-inset-top))]" : "top-[calc(8rem+env(safe-area-inset-top))]")
    : (mode === "view" ? "top-3" : "top-16");
  const popupPosition = floating ? "left-1/2 top-20 -translate-x-1/2" : "right-3 top-3";
  const notePosition = tall
    ? "bottom-[calc(var(--sheet,0px)+1rem+env(safe-area-inset-bottom))] left-[4.75rem] right-3"
    : floating
      ? "bottom-[4.5rem] left-[21rem]"
      : "bottom-3 left-3";
  const measureLabel = mode === "area" ? `${formatDka(area)} дка · ${formatDistance(distance)}` : formatDistance(distance);

  return (
    <div className={tall || floating ? "relative h-full w-full" : "flex h-full min-h-0 flex-col"}>
      {!tall ? (
        <div className={floating ? "pointer-events-none absolute bottom-3 left-[21rem] right-[26rem] z-[500] flex justify-center" : undefined}>
          <div className={floating ? "pointer-events-auto mx-glass flex max-w-full flex-nowrap items-center justify-center gap-1 overflow-x-auto rounded-2xl p-1.5 [&>*]:shrink-0 [&>*]:whitespace-nowrap" : "mb-2 flex flex-nowrap items-center gap-2 overflow-x-auto [&>*]:shrink-0 [&>*]:whitespace-nowrap"}>
            {mode === "view" ? (
              <>
                <button className="mx-tool" type="button" onClick={startDraw}>Нова нива</button>
                <button className="mx-tool" type="button" onClick={startMeasure}>Разстояние</button>
                <button className="mx-tool" type="button" onClick={startArea}>Площ</button>
                {highlightId ? <button className="mx-tool" type="button" onClick={startEdit}>Граници</button> : null}
                {highlightId ? <button className="mx-tool" type="button" onClick={startPoi}>Точка</button> : null}
                {canRestore ? <button className="mx-tool" type="button" onClick={() => void restoreGeom()}>Върни границите</button> : null}
                {highlightId ? <button className="mx-tool" type="button" disabled={busy} onClick={() => void cutOut()}>Изрежи</button> : null}
                {canRestore ? <button className="mx-tool" type="button" disabled={busy} onClick={() => void undoCut()}>Назад</button> : null}
                {highlightId ? <button className="mx-tool mx-tool-danger" type="button" disabled={busy} onClick={() => void removeField()}>Изтрий</button> : null}
              </>
            ) : (
              <>
                {mode === "draw" || mode === "edit" ? <button className="mx-tool mx-tool-primary" type="button" disabled={busy || pointCount < 3} onClick={() => void (mode === "draw" ? saveDrawn() : saveEdited())}>Запази</button> : null}
                {canUndo ? <button className="mx-tool" type="button" onClick={undo}>Назад</button> : null}
                <button className="mx-tool" type="button" onClick={cancel}>Откажи</button>
              </>
            )}
            <span className="ml-auto flex items-center gap-1">
              {mode === "measure" || mode === "area" ? <span className="px-2 py-1 text-xs tabular-nums">{measureLabel}</span> : null}
              <button className="mx-tool" type="button" onClick={fitAll}>Всички</button>
              <button className="mx-tool" type="button" aria-label="Приближи" onClick={() => map.current?.zoomIn()}>+</button>
              <button className="mx-tool" type="button" aria-label="Отдалечи" onClick={() => map.current?.zoomOut()}>−</button>
            </span>
          </div>
        </div>
      ) : null}
      <div className={tall || floating ? "relative h-full w-full" : "relative min-h-0 flex-1"}>
        {tall && mode !== "view" ? (
          <div className={`absolute z-[500] flex items-center justify-between gap-2 px-3 py-2 text-sm ${floating ? "mx-glass left-3 right-3 top-[calc(4.75rem+env(safe-area-inset-top))] rounded-2xl" : "left-0 right-0 top-0 bg-[var(--mx-card)] shadow"}`}>
            <div className="min-w-0 truncate text-xs font-medium">
              {mode === "draw" ? `Нова нива · ${pointCount} точки`
                : mode === "poi" ? "Точка"
                  : mode === "measure" ? `Разстояние · ${formatDistance(distance)}`
                    : mode === "area" ? `Площ · ${formatDka(area)} дка · ${formatDistance(distance)}`
                      : `Граници · ${pointCount} точки`}
            </div>
            <div className="flex shrink-0 gap-2">
              {canUndo ? <button className="mx-tool" type="button" onClick={undo}>Назад</button> : null}
              {mode === "draw" || mode === "edit" ? <button className="mx-tool mx-tool-primary" type="button" disabled={busy || pointCount < 3} onClick={() => void (mode === "draw" ? saveDrawn() : saveEdited())}>Запази</button> : null}
              <button className="mx-btn mx-btn-icon" type="button" aria-label="Откажи" onClick={cancel}><X className="h-4 w-4" aria-hidden /></button>
            </div>
          </div>
        ) : null}
        {tall ? (
          <>
            <div className={`absolute left-3 z-[500] flex flex-col gap-2 ${controlsTop}`}>
              <button className="mx-btn mx-btn-icon" type="button" aria-label="Моята локация" onClick={() => map.current?.locate({ setView: true, maxZoom: 17 })}>
                <LocateFixed className="h-5 w-5" aria-hidden />
              </button>
              <button className={`mx-btn mx-btn-icon ${tools ? "mx-btn-primary" : ""}`} type="button" aria-label="Инструменти" aria-expanded={tools} onClick={() => setTools((value) => !value)}>
                <SlidersHorizontal className="h-5 w-5" aria-hidden />
              </button>
            </div>
            {tools && mode === "view" ? (
              <div className="mx-glass absolute bottom-[calc(var(--sheet,0px)+5rem+env(safe-area-inset-bottom))] left-3 right-3 z-[500] flex max-h-64 flex-col gap-0.5 overflow-auto rounded-2xl p-2 text-sm">
                <button className="mx-row" type="button" onClick={() => { startMeasure(); setTools(false); }}>Разстояние</button>
                <button className="mx-row" type="button" onClick={() => { startArea(); setTools(false); }}>Площ</button>
                {!highlightId ? <p className="px-3 py-1 text-xs mx-muted">За останалите действия избери нива.</p> : null}
                <button className="mx-row" type="button" disabled={!highlightId} onClick={() => { startEdit(); setTools(false); }}>Граници</button>
                <button className="mx-row" type="button" disabled={!highlightId} onClick={() => { startPoi(); setTools(false); }}>Точка</button>
                <button className="mx-row" type="button" disabled={!highlightId || busy} onClick={() => { void cutOut(); setTools(false); }}>Изрежи</button>
                <button className="mx-row" type="button" disabled={!canRestore} onClick={() => { void restoreGeom(); setTools(false); }}>Върни границите</button>
                {canRestore ? <button className="mx-row" type="button" disabled={busy} onClick={() => { void undoCut(); setTools(false); }}>Назад изрязване</button> : null}
                <button className="mx-row mx-tool-danger" type="button" disabled={!highlightId || busy} onClick={() => { void removeField(); setTools(false); }}>Изтрий нива</button>
              </div>
            ) : null}
            {mode === "view" ? (
              <button
                className="mx-btn mx-btn-primary mx-btn-fab absolute left-3 z-[500]"
                type="button"
                aria-label="Нова нива"
                style={{ bottom: "calc(var(--sheet, 0px) + 1rem + env(safe-area-inset-bottom))" }}
                onClick={startDraw}
              >
                <Plus className="h-6 w-6" aria-hidden />
              </button>
            ) : null}
            <div className={`absolute right-3 z-[500] flex flex-col items-end gap-2 ${controlsTop}`}>
              <button className="mx-btn text-xs font-semibold" type="button" onClick={fitAll}>Всички</button>
              <button className="mx-btn mx-btn-icon" type="button" aria-label="Приближи" onClick={() => map.current?.zoomIn()}>
                <Plus className="h-5 w-5" aria-hidden />
              </button>
              <button className="mx-btn mx-btn-icon" type="button" aria-label="Отдалечи" onClick={() => map.current?.zoomOut()}>
                <Minus className="h-5 w-5" aria-hidden />
              </button>
            </div>
          </>
        ) : null}
        <div ref={host} className={tall || floating ? "h-full w-full" : "h-full min-h-[24rem] w-full rounded-lg border border-[var(--mx-line)]"} />
        {note ? <p role="status" className={`mx-glass absolute z-[500] max-w-xs rounded-xl px-3 py-2 text-xs ${notePosition}`}>{note}</p> : null}
        {hover && mode === "view" ? (
          <div className="mx-glass pointer-events-none absolute z-[500] rounded-lg px-2 py-1 text-xs" style={{ left: hover.x + 12, top: hover.y + 12 }}>
            <div className="font-semibold">{hover.name}</div>
            <div className="mx-muted">{[hover.area, hover.crop].filter(Boolean).join(" · ")}</div>
          </div>
        ) : null}
        {pendingPoi ? (
          <div className={`mx-glass absolute z-[500] w-48 rounded-2xl p-2 text-sm ${popupPosition}`}>
            <div className="mb-1 px-2 text-xs mx-muted">Каква точка?</div>
            {KINDS.map((kind) => <button key={kind} className="mx-row" type="button" onClick={() => void placePoi(kind)}>{kind}</button>)}
            <button className="mx-row text-xs underline" type="button" onClick={() => setPendingPoi(null)}>Откажи</button>
          </div>
        ) : null}
        {overlaps.length > 0 ? (
          <div className={`mx-glass absolute z-[500] w-64 rounded-2xl p-2 text-sm ${popupPosition}`}>
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="text-xs mx-muted">От коя да изрежа?</span>
              <button className="text-xs underline" type="button" onClick={() => setOverlaps([])}>Затвори</button>
            </div>
            <button className="mx-btn mx-btn-primary mb-2 w-full text-xs" type="button" onClick={() => void cutAll()}>Изрежи от всички ({overlaps.length})</button>
            <ul>
              {overlaps.map((item) => (
                <li key={item.id}>
                  <button className="mx-row" type="button" onClick={() => void applyCut(item)}>
                    <span className="min-w-0">
                      <span className="block font-semibold">{item.name}</span>
                      <span className="block text-xs mx-muted">{item.area_dka} дка · общи {item.overlap_dka}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {choices.length > 1 && mode === "view" && overlaps.length === 0 ? (
          <div className={`mx-glass absolute z-[500] w-60 rounded-2xl p-2 text-sm ${popupPosition}`}>
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="text-xs mx-muted">Коя нива?</span>
              <button className="text-xs underline" type="button" onClick={() => setChoices([])}>Затвори</button>
            </div>
            <ul>
              {choices.map((hit) => (
                <li key={hit.id}>
                  <button className="mx-row" type="button" onClick={() => { onSelect?.(hit); setChoices([]); }}>
                    <span className="min-w-0">
                      <span className="block font-semibold">{hit.localName || hit.name}</span>
                      <span className="block text-xs mx-muted">{hit.name} · {hit.areaDka ?? "?"} дка</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
