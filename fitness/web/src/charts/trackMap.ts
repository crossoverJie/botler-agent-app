import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { RacePlan } from '../types';

export type MapLayerKey = 'amap-road' | 'amap-sat' | 'topo';

interface TileSpec {
  label: string;
  coordSys: 'gcj02' | 'wgs84';
  urls: string[];
  subdomains?: string[];
  maxZoom: number;
  attribution: string;
}

const TILE_SPECS: Record<MapLayerKey, TileSpec> = {
  'amap-road': {
    label: '高德路网',
    coordSys: 'gcj02',
    urls: ['https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}'],
    subdomains: ['1', '2', '3', '4'],
    maxZoom: 18,
    attribution: '© 高德地图',
  },
  'amap-sat': {
    label: '高德卫星',
    coordSys: 'gcj02',
    urls: [
      'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
      'https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}',
    ],
    subdomains: ['1', '2', '3', '4'],
    maxZoom: 18,
    attribution: '© 高德卫星',
  },
  topo: {
    label: '等高线地形',
    coordSys: 'wgs84',
    urls: ['https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png'],
    subdomains: ['a', 'b', 'c'],
    maxZoom: 18,
    attribution: '© CyclOSM / OpenStreetMap',
  },
};

export const MAP_LAYERS: { key: MapLayerKey; label: string }[] = [
  { key: 'amap-road', label: '高德路网' },
  { key: 'amap-sat', label: '卫星影像' },
  { key: 'topo', label: '等高线地形' },
];

/** Accurate WGS-84 → GCJ-02 (China Mars coordinate) transform for AMap alignment. */
function wgs84ToGcj02(lat: number, lon: number): [number, number] {
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  const dLat = transformLat(lon - 105.0, lat - 35.0);
  const dLon = transformLon(lon - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  const adjLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * Math.PI);
  const adjLon = (dLon * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [lat + adjLat, lon + adjLon];
}

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320.0 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLon(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

function toLayerLatLng(lat: number, lon: number, coordSys: 'gcj02' | 'wgs84'): [number, number] {
  return coordSys === 'gcj02' ? wgs84ToGcj02(lat, lon) : [lat, lon];
}

let map: L.Map | null = null;
let overlayGroup: L.LayerGroup | null = null;
let hoverMarker: L.CircleMarker | null = null;
let currentCoordSys: 'gcj02' | 'wgs84' = 'gcj02';
let currentPlan: RacePlan | null = null;
let fullBounds: L.LatLngBounds | null = null;

export function disposeTrackMap(): void {
  if (map) {
    map.remove();
    map = null;
  }
  overlayGroup = null;
  hoverMarker = null;
  fullBounds = null;
}

export function resetMapBounds(): void {
  if (map && fullBounds) {
    map.fitBounds(fullBounds, { padding: [26, 26], animate: true });
  }
}

/** Highlight a specific km point on the map (called from elevation chart hover). */
export function setMapHoverKm(km: number | null): void {
  if (!map || !currentPlan) return;
  if (km == null) {
    if (hoverMarker) {
      hoverMarker.remove();
      hoverMarker = null;
    }
    return;
  }
  const pt = currentPlan.track.reduce((best, cur) =>
    Math.abs(cur[0] - km) < Math.abs(best[0] - km) ? cur : best,
  );
  const ll = toLayerLatLng(pt[1], pt[2], currentCoordSys);
  if (!hoverMarker) {
    hoverMarker = L.circleMarker(ll, {
      radius: 7,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#4f46e5',
      fillOpacity: 1,
      pane: 'markerPane',
    }).addTo(map);
  } else {
    hoverMarker.setLatLng(ll);
  }
}

export function renderTrackMap(
  container: HTMLElement,
  plan: RacePlan,
  layerKey: MapLayerKey,
  activeHazardId: string | null,
  onSelectHazard?: (id: string | null) => void,
): void {
  disposeTrackMap();
  currentPlan = plan;
  const spec = TILE_SPECS[layerKey];
  currentCoordSys = spec.coordSys;

  map = L.map(container, {
    zoomControl: true,
    scrollWheelZoom: false,
    attributionControl: true,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
  });

  for (const url of spec.urls) {
    L.tileLayer(url, {
      subdomains: spec.subdomains ?? ['1', '2', '3', '4'],
      maxZoom: spec.maxZoom,
      attribution: spec.attribution,
      crossOrigin: true,
    }).addTo(map);
  }

  overlayGroup = L.layerGroup().addTo(map);

  const allPts = plan.track.map((p) => toLayerLatLng(p[1], p[2], spec.coordSys));

  // White halo under track so it stays legible over both satellite and road tiles
  L.polyline(allPts, {
    color: '#ffffff',
    weight: 6.5,
    opacity: 0.85,
    lineJoin: 'round',
    lineCap: 'round',
  }).addTo(overlayGroup);

  const mainLine = L.polyline(allPts, {
    color: '#f59e0b',
    weight: 3.6,
    opacity: 0.96,
    lineJoin: 'round',
    lineCap: 'round',
  }).addTo(overlayGroup);

  fullBounds = mainLine.getBounds();

  // Subtle 5km milepost dots
  for (const kmMark of [5, 10, 15, 20, 25]) {
    const pt = plan.track.reduce((best, cur) =>
      Math.abs(cur[0] - kmMark) < Math.abs(best[0] - kmMark) ? cur : best,
    );
    const ll = toLayerLatLng(pt[1], pt[2], spec.coordSys);
    const icon = L.divIcon({
      className: 'map-km-icon',
      html: `<span>${kmMark}K</span>`,
      iconSize: [28, 16],
      iconAnchor: [14, 8],
    });
    L.marker(ll, { icon, interactive: false }).addTo(overlayGroup);
  }

  // Hazard segments
  let activeBounds: L.LatLngBounds | null = null;
  for (const hz of plan.hazards) {
    const seg = plan.track
      .filter((p) => p[0] >= hz.startKm && p[0] <= hz.endKm)
      .map((p) => toLayerLatLng(p[1], p[2], spec.coordSys));
    if (seg.length < 2) continue;

    const isActive = hz.id === activeHazardId;
    const color = hz.severity === 'extreme' ? '#dc2626' : hz.severity === 'high' ? '#ea580c' : '#4f46e5';

    const hzLine = L.polyline(seg, {
      color,
      weight: isActive ? 7 : 5,
      opacity: activeHazardId && !isActive ? 0.35 : 0.95,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(overlayGroup);

    hzLine.bindTooltip(
      `<b>${hz.title}</b> (${hz.startKm}–${hz.endKm}km)<br/>${hz.badge}`,
      { sticky: true, direction: 'top' },
    );

    if (onSelectHazard) {
      hzLine.on('click', () => onSelectHazard(isActive ? null : hz.id));
    }

    if (isActive) {
      activeBounds = hzLine.getBounds();
    }
  }

  // Peak elevation marker (anchored below-right so it stays clear of start/finish to the north-west)
  const peakPt = plan.track.reduce((best, cur) => (cur[3] > best[3] ? cur : best));
  const peakEle = Math.round(peakPt[3]);
  const peakLL = toLayerLatLng(peakPt[1], peakPt[2], spec.coordSys);
  const peakIcon = L.divIcon({
    className: 'map-pin-icon peak',
    html: `<span>▲ ${peakEle}m 最高点</span>`,
    iconSize: [112, 22],
    iconAnchor: [-6, 10],
  });
  L.marker(peakLL, { icon: peakIcon })
    .bindPopup(`<b>全场最高点 · ${peakEle}m</b><br/>${peakPt[0].toFixed(1)} km`)
    .addTo(overlayGroup);

  // Start / Finish marker (anchored above-left)
  const startLL = toLayerLatLng(plan.track[0][1], plan.track[0][2], spec.coordSys);
  const startIcon = L.divIcon({
    className: 'map-pin-icon start',
    html: `<span>起/终点</span>`,
    iconSize: [58, 22],
    iconAnchor: [58, 24],
  });
  L.marker(startLL, { icon: startIcon })
    .bindPopup(`<b>起终点（闭合环线）</b><br/>海拔 ${plan.stats.startEleM}m · ${plan.startTime} 发枪`)
    .addTo(overlayGroup);

  // Checkpoints (auto-rendered once checkpoints are populated)
  for (const cp of plan.checkpoints) {
    const pt = plan.track.reduce((best, cur) =>
      Math.abs(cur[0] - cp.km) < Math.abs(best[0] - cp.km) ? cur : best,
    );
    const ll = toLayerLatLng(pt[1], pt[2], spec.coordSys);
    const cpIcon = L.divIcon({
      className: 'map-pin-icon cp',
      html: `<span>${cp.name}</span>`,
      iconSize: [54, 20],
      iconAnchor: [27, 20],
    });
    L.marker(ll, { icon: cpIcon })
      .bindPopup(
        `<b>${cp.name}</b> · ${cp.km.toFixed(1)} km` +
          (cp.cutoffTime ? `<br/>关门：${cp.cutoffTime}` : '') +
          (cp.services?.length ? `<br/>补给：${cp.services.join(' / ')}` : ''),
      )
      .addTo(overlayGroup);
  }

  if (activeBounds) {
    map.fitBounds(activeBounds, { padding: [46, 46], maxZoom: 16, animate: false });
  } else if (fullBounds) {
    map.fitBounds(fullBounds, { padding: [26, 26], animate: false });
  }
}
