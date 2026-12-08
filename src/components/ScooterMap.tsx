'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Popup, Polygon, Polyline, useMap } from 'react-leaflet';

type Scooter = {
  id: string;
  scooter_code: string;
  model: string;
  battery: number;
  latitude: number;
  longitude: number;
  status: string;
};

type ParkingStation = { id: string; name: string; latitude: number; longitude: number; capacity: number };
type RoutePoint = { latitude: number; longitude: number };
type UserPosition = { latitude: number; longitude: number } | null;

const PARKING_STATIONS: ParkingStation[] = [
  { id: 'parking-center', name: 'Markaziy turargoh', latitude: 41.311, longitude: 69.278, capacity: 12 },
  { id: 'parking-north', name: 'Shimoliy turargoh', latitude: 41.348, longitude: 69.278, capacity: 10 },
  { id: 'parking-east', name: 'Sharqiy turargoh', latitude: 41.309, longitude: 69.321, capacity: 8 },
  { id: 'parking-south', name: 'Janubiy turargoh', latitude: 41.274, longitude: 69.267, capacity: 10 },
  { id: 'parking-west', name: 'G‘arbiy turargoh', latitude: 41.318, longitude: 69.221, capacity: 8 },
  { id: 'parking-southwest', name: 'Yangi turargoh', latitude: 41.282, longitude: 69.226, capacity: 8 },
];

type YandexMapInstance = {
  addChild: (child: unknown) => void;
  removeChild: (child: unknown) => void;
  setLocation: (location: { center?: [number, number]; zoom?: number; duration?: number }) => void;
  destroy: () => void;
};

type YandexApi = {
  ready: Promise<unknown>;
  YMap: new (element: HTMLElement, props: { location: { center: [number, number]; zoom: number } }) => YandexMapInstance;
  YMapDefaultSchemeLayer: new (props?: { theme?: 'light' | 'dark' }) => unknown;
  YMapDefaultFeaturesLayer: new (props?: { zIndex?: number }) => unknown;
  YMapMarker: new (props: { coordinates: [number, number] }, element: HTMLElement) => unknown;
  YMapFeature: new (props: { geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'LineString'; coordinates: number[][] }; style: { fill?: string; stroke?: Array<{ color: string; width: number }>; zIndex?: number } }) => unknown;
};

declare global {
  interface Window {
    ymaps3?: YandexApi;
  }
}

const COLORS: Record<string, string> = {
  available: '#79b832',
  rented: '#e8a735',
  offline: '#8c9188',
  maintenance: '#df5944',
};

// Approximate riding boundary from the user's reference image; make this editable for the operator.
const RIDE_CENTER: [number, number] = [69.267, 41.31];
const RIDE_RADIUS_METERS = 6000;
const ZONE_BOUNDS = [[68.7, 40.8], [69.9, 40.8], [69.9, 41.8], [68.7, 41.8], [68.7, 40.8]];

function circleRing(center: [number, number], radiusMeters: number, reverse = false): number[][] {
  const points: number[][] = [];
  for (let step = 0; step <= 96; step += 1) {
    const index = reverse ? 96 - step : step;
    const angle = (index / 96) * Math.PI * 2;
    const latitudeOffset = (radiusMeters / 111320) * Math.sin(angle);
    const longitudeOffset = (radiusMeters / (111320 * Math.cos(center[1] * Math.PI / 180))) * Math.cos(angle);
    points.push([center[0] + longitudeOffset, center[1] + latitudeOffset]);
  }
  return points;
}

const allowedRing = circleRing(RIDE_CENTER, RIDE_RADIUS_METERS);
const forbiddenHole = circleRing(RIDE_CENTER, RIDE_RADIUS_METERS, true);
const noRidePolygon = [ZONE_BOUNDS, forbiddenHole];

function addYandexZones(api: YandexApi, map: YandexMapInstance) {
  map.addChild(new api.YMapFeature({
    geometry: { type: 'Polygon', coordinates: noRidePolygon },
    style: { fill: 'rgba(220, 38, 38, 0.3)', stroke: [{ color: '#dc2626', width: 2 }], zIndex: 1850 },
  }));
  map.addChild(new api.YMapFeature({
    geometry: { type: 'Polygon', coordinates: [allowedRing] },
    style: { fill: 'rgba(255, 255, 255, 0.82)', stroke: [{ color: '#bd42f5', width: 3 }], zIndex: 1851 },
  }));
}

let yandexLoader: Promise<YandexApi> | null = null;

function loadYandex(apiKey: string): Promise<YandexApi> {
  if (window.ymaps3) return window.ymaps3.ready.then(() => window.ymaps3!);
  if (yandexLoader) return yandexLoader;

  yandexLoader = new Promise<YandexApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://api-maps.yandex.ru/v3/?apikey=${encodeURIComponent(apiKey)}&lang=ru_RU`;
    script.async = true;
    script.onload = () => {
      if (!window.ymaps3) {
        reject(new Error('Yandex Maps API yuklanmadi'));
        return;
      }
      window.ymaps3.ready.then(() => resolve(window.ymaps3!)).catch(reject);
    };
    script.onerror = () => reject(new Error('Yandex Maps API bilan bog‘lanib bo‘lmadi'));
    document.head.appendChild(script);
  }).catch((error) => {
    yandexLoader = null;
    throw error;
  });

  return yandexLoader;
}

function LocateControl() {
  const map = useMap();
  return (
    <button
      type="button"
      className="leaflet-locate-control"
      title="Joylashuvimni ko‘rsatish"
      aria-label="Joylashuvimni ko‘rsatish"
      onClick={(event) => {
        event.stopPropagation();
        if (navigator.geolocation) map.locate({ setView: true, maxZoom: 16 });
      }}
    >
      ◎
    </button>
  );
}

function Recenter({ userPosition }: { userPosition: UserPosition }) {
  const map = useMap();
  useEffect(() => {
    if (userPosition) map.flyTo([userPosition.latitude, userPosition.longitude], 16, { duration: 0.8 });
  }, [map, userPosition]);
  return null;
}

function OSMMap({ scooters, onSelect, userPosition, routePoints }: { scooters: Scooter[]; onSelect: (scooter: Scooter | null) => void; userPosition: UserPosition; routePoints: RoutePoint[] }) {
  const outerRing = ZONE_BOUNDS.map(([longitude, latitude]) => [latitude, longitude] as [number, number]);
  const holeRing = forbiddenHole.map(([longitude, latitude]) => [latitude, longitude] as [number, number]);
  const allowedPositions = allowedRing.map(([longitude, latitude]) => [latitude, longitude] as [number, number]);
  return (
    <MapContainer center={[RIDE_CENTER[1], RIDE_CENTER[0]]} zoom={11.6} style={{ height: '100%', width: '100%' }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <LocateControl />
      <Recenter userPosition={userPosition} />
      <Polygon positions={[outerRing, holeRing]} pathOptions={{ color: '#dc2626', fillColor: '#dc2626', fillOpacity: 0.3, weight: 2 }} />
      <Polygon positions={allowedPositions} pathOptions={{ color: '#bd42f5', fillColor: '#fff', fillOpacity: 0.82, weight: 3 }} />
      {routePoints.length > 1 && <Polyline positions={routePoints.map((point) => [point.latitude, point.longitude] as [number, number])} pathOptions={{ color: '#7c3aed', weight: 6, opacity: 0.88 }} />}
      {scooters.map((scooter) => (
        <Marker
          key={scooter.id}
          position={[scooter.latitude, scooter.longitude]}
          icon={L.divIcon({
            className: '',
            html: `<div style="background:${COLORS[scooter.status] || '#777'};width:30px;height:30px;border-radius:50% 50% 50% 5px;transform:rotate(-45deg);border:3px solid white;box-shadow:0 3px 12px #17210e55"></div>`,
            iconSize: [30, 30],
            iconAnchor: [15, 30],
          })}
          eventHandlers={{ click: () => onSelect(scooter) }}
        >
          <Popup>
            <b>{scooter.scooter_code}</b><br />
            {scooter.model}<br />
            Batareya: {scooter.battery}%<br />
            Holati: {scooter.status === 'available' ? 'Mavjud' : scooter.status}
          </Popup>
        </Marker>
      ))}
      {PARKING_STATIONS.map((station) => (
        <Marker key={station.id} position={[station.latitude, station.longitude]} icon={stationIcon()}>
          <Popup><b>{station.name}</b><br />{station.capacity} ta samokat uchun joy</Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}

function YandexMap({ scooters, onSelect, onFallback, onReady, userPosition, routePoints }: { scooters: Scooter[]; onSelect: (scooter: Scooter | null) => void; onFallback: () => void; onReady: () => void; userPosition: UserPosition; routePoints: RoutePoint[] }) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<YandexMapInstance | null>(null);
  const markersRef = useRef<unknown[]>([]);
  const stationMarkersRef = useRef<unknown[]>([]);
  const routeFeatureRef = useRef<unknown | null>(null);
  const zoomRef = useRef(11.6);
  const scootersRef = useRef(scooters);
  const routeRef = useRef(routePoints);
  const selectRef = useRef(onSelect);
  scootersRef.current = scooters;
  routeRef.current = routePoints;
  selectRef.current = onSelect;

  const syncMarkers = useCallback((api: YandexApi, map: YandexMapInstance) => {
    markersRef.current.forEach((marker) => map.removeChild(marker));
    markersRef.current = scootersRef.current.map((scooter) => {
      const markerElement = document.createElement('button');
      markerElement.type = 'button';
      markerElement.className = `yandex-scooter-marker yandex-scooter-marker-${scooter.status}`;
      markerElement.style.setProperty('--marker-color', COLORS[scooter.status] || '#777');
      markerElement.textContent = '🛴';
      markerElement.title = `${scooter.scooter_code} · 🔋 ${scooter.battery}%`;
      markerElement.setAttribute('aria-label', `${scooter.scooter_code}, ${scooter.model}, batareya ${scooter.battery}%`);
      markerElement.addEventListener('click', (event) => {
        event.stopPropagation();
        selectRef.current(scooter);
      });
      const marker = new api.YMapMarker({ coordinates: [scooter.longitude, scooter.latitude] }, markerElement);
      map.addChild(marker);
      return marker;
    });
  }, []);

  const syncStations = useCallback((api: YandexApi, map: YandexMapInstance) => {
    stationMarkersRef.current.forEach((marker) => map.removeChild(marker));
    stationMarkersRef.current = PARKING_STATIONS.map((station) => {
      const element = createStationElement(station);
      return new api.YMapMarker({ coordinates: [station.longitude, station.latitude] }, element);
    });
    stationMarkersRef.current.forEach((marker) => map.addChild(marker));
  }, []);

  useEffect(() => {
    let active = true;
    let map: YandexMapInstance | null = null;
    const timeout = window.setTimeout(onFallback, 12000);

    loadYandex(process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY || '')
      .then((api) => {
        if (!active || !host.current) return;
        map = new api.YMap(host.current, { location: { center: RIDE_CENTER, zoom: 11.6 } });
        map.addChild(new api.YMapDefaultSchemeLayer({ theme: 'light' }));
        map.addChild(new api.YMapDefaultFeaturesLayer({ zIndex: 1800 }));
        addYandexZones(api, map);
        if (routeRef.current.length > 1) {
          routeFeatureRef.current = new api.YMapFeature({ geometry: { type: 'LineString', coordinates: routeRef.current.map((point) => [point.longitude, point.latitude]) }, style: { stroke: [{ color: '#7c3aed', width: 6 }], zIndex: 1900 } });
          map.addChild(routeFeatureRef.current);
        }
        mapRef.current = map;
        syncMarkers(api, map);
        syncStations(api, map);
        window.clearTimeout(timeout);
        onReady();
      })
      .catch(() => {
        if (active) onFallback();
      });

    return () => {
      active = false;
      window.clearTimeout(timeout);
      if (map) {
        if (routeFeatureRef.current) map.removeChild(routeFeatureRef.current);
        routeFeatureRef.current = null;
        markersRef.current.forEach((marker) => map!.removeChild(marker));
        markersRef.current = [];
        stationMarkersRef.current.forEach((marker) => map!.removeChild(marker));
        stationMarkersRef.current = [];
        map.destroy();
      }
      mapRef.current = null;
    };
  }, [onFallback, onReady, syncMarkers, syncStations]);

  useEffect(() => {
    const api = window.ymaps3;
    const map = mapRef.current;
    if (!api || !map) return;
    if (routeFeatureRef.current) map.removeChild(routeFeatureRef.current);
    routeFeatureRef.current = routePoints.length > 1 ? new api.YMapFeature({ geometry: { type: 'LineString', coordinates: routePoints.map((point) => [point.longitude, point.latitude]) }, style: { stroke: [{ color: '#7c3aed', width: 6 }], zIndex: 1900 } }) : null;
    if (routeFeatureRef.current) map.addChild(routeFeatureRef.current);
  }, [routePoints]);

  useEffect(() => {
    const api = window.ymaps3;
    const map = mapRef.current;
    if (api && map) syncMarkers(api, map);
  }, [scooters, syncMarkers]);

  useEffect(() => {
    if (userPosition) mapRef.current?.setLocation({ center: [userPosition.longitude, userPosition.latitude], zoom: 16, duration: 500 });
  }, [userPosition]);

  const locate = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => mapRef.current?.setLocation({ center: [coords.longitude, coords.latitude], zoom: 16, duration: 450 }),
      () => undefined,
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const zoom = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    zoomRef.current = Math.max(4, Math.min(19, zoomRef.current + delta));
    map.setLocation({ zoom: zoomRef.current, duration: 250 });
  };

  return (
    <>
      <div ref={host} className="yandex-map-canvas" />
      <div className="yandex-map-controls" aria-label="Boshqaruvlar">
        <button type="button" onClick={() => zoom(1)} aria-label="Kattalashtirish">+</button>
        <button type="button" onClick={() => zoom(-1)} aria-label="Kichraytirish">−</button>
        <button type="button" onClick={locate} aria-label="Joylashuvimni ko‘rsatish" title="Joylashuvimni ko‘rsatish">◎</button>
      </div>
    </>
  );
}

function OpenFreeMap({ scooters, onSelect, onFallback, userPosition, routePoints }: { scooters: Scooter[]; onSelect: (scooter: Scooter | null) => void; onFallback: () => void; userPosition: UserPosition; routePoints: RoutePoint[] }) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('maplibre-gl').Map | null>(null);
  const markersRef = useRef<import('maplibre-gl').Marker[]>([]);
  const stationMarkersRef = useRef<import('maplibre-gl').Marker[]>([]);
  const scootersRef = useRef(scooters);
  const selectRef = useRef(onSelect);
  const routeRef = useRef(routePoints);
  scootersRef.current = scooters;
  selectRef.current = onSelect;
  routeRef.current = routePoints;

  useEffect(() => {
    let active = true;
    let loaded = false;
    let map: import('maplibre-gl').Map | null = null;
    const timeout = window.setTimeout(() => { if (active && !loaded) onFallback(); }, 12000);

    import('maplibre-gl').then(({ Map, NavigationControl, GeolocateControl, Marker }) => {
      if (!active || !host.current) return;
      map = new Map({ container: host.current, style: 'https://tiles.openfreemap.org/styles/liberty', center: RIDE_CENTER, zoom: 11.6 });
      map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
      map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
      map.on('load', () => {
        if (!map || !active) return;
        loaded = true;
        window.clearTimeout(timeout);
        const zones = {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: { color: '#dc2626', opacity: 0.3 }, geometry: { type: 'Polygon', coordinates: noRidePolygon } },
            { type: 'Feature', properties: { color: '#ffffff', opacity: 0.82 }, geometry: { type: 'Polygon', coordinates: [allowedRing] } },
            { type: 'Feature', properties: { color: '#bd42f5' }, geometry: { type: 'LineString', coordinates: allowedRing } },
          ],
        } as const;
        map.addSource('scooter-zones', { type: 'geojson', data: zones as never });
        map.addLayer({ id: 'scooter-zones-fill', type: 'fill', source: 'scooter-zones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] } });
        map.addLayer({ id: 'scooter-zones-line', type: 'line', source: 'scooter-zones', paint: { 'line-color': ['get', 'color'], 'line-width': 2 } });
        map.addSource('scooter-route', { type: 'geojson', data: routeFeature(routeRef.current) as never });
        map.addLayer({ id: 'scooter-route-line', type: 'line', source: 'scooter-route', paint: { 'line-color': '#7c3aed', 'line-width': 5, 'line-opacity': 0.9 } });
        syncMarkers(Marker, map, markersRef.current, scootersRef.current, (scooter) => selectRef.current(scooter));
        syncStationMarkers(Marker, map, stationMarkersRef.current);
      });
      mapRef.current = map;
    }).catch(() => { if (active) onFallback(); });

    return () => {
      active = false;
      window.clearTimeout(timeout);
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      stationMarkersRef.current.forEach((marker) => marker.remove());
      stationMarkersRef.current = [];
      map?.remove();
      mapRef.current = null;
    };
  }, [onFallback]);

  useEffect(() => {
    const source = mapRef.current?.getSource('scooter-route') as import('maplibre-gl').GeoJSONSource | undefined;
    if (source) source.setData(routeFeature(routePoints) as never);
  }, [routePoints]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.isStyleLoaded()) {
      import('maplibre-gl').then(({ Marker }) => syncMarkers(Marker, map, markersRef.current, scooters, onSelect));
    }
  }, [scooters, onSelect]);

  useEffect(() => {
    if (userPosition) mapRef.current?.flyTo({ center: [userPosition.longitude, userPosition.latitude], zoom: 16, duration: 800 });
  }, [userPosition]);

  return <div ref={host} className="openfreemap-canvas" />;
}

function routeFeature(points: RoutePoint[]) {
  return { type: 'FeatureCollection', features: points.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map((point) => [point.longitude, point.latitude]) } }] : [] };
}

function createStationElement(station: ParkingStation) {
  const element = document.createElement('div');
  element.className = 'parking-station-marker';
  element.textContent = 'P';
  element.title = `${station.name} · ${station.capacity} ta joy`;
  element.setAttribute('aria-label', `${station.name}, ${station.capacity} ta samokat uchun joy`);
  return element;
}

function stationIcon() {
  return L.divIcon({ className: '', html: '<div class="parking-station-marker">P</div>', iconSize: [36, 36], iconAnchor: [18, 18] });
}

function syncStationMarkers(
  Marker: typeof import('maplibre-gl').Marker,
  map: import('maplibre-gl').Map,
  refs: import('maplibre-gl').Marker[],
) {
  refs.forEach((marker) => marker.remove());
  refs.splice(0);
  PARKING_STATIONS.forEach((station) => {
    const element = createStationElement(station);
    refs.push(new Marker({ element, anchor: 'center' }).setLngLat([station.longitude, station.latitude]).addTo(map));
  });
}

function syncMarkers(
  Marker: typeof import('maplibre-gl').Marker,
  map: import('maplibre-gl').Map,
  refs: import('maplibre-gl').Marker[],
  scooters: Scooter[],
  onSelect: (scooter: Scooter | null) => void,
) {
  refs.forEach((marker) => marker.remove());
  refs.splice(0);
  scooters.forEach((scooter) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'openfree-scooter-marker';
    element.style.background = COLORS[scooter.status] || '#777';
    element.textContent = '🛴';
    element.title = `${scooter.scooter_code} · 🔋 ${scooter.battery}%`;
    element.setAttribute('aria-label', `${scooter.scooter_code}, batareya ${scooter.battery}%`);
    element.onclick = () => onSelect(scooter);
    refs.push(new Marker({ element, anchor: 'bottom' }).setLngLat([scooter.longitude, scooter.latitude]).addTo(map));
  });
}

export default function ScooterMap({ scooters, onScooterSelect, userPosition = null, routePoints = [] }: { scooters: Scooter[]; onScooterSelect?: (scooter: Scooter | null) => void; userPosition?: UserPosition; routePoints?: RoutePoint[] }) {
  const apiKey = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY;
  const [provider, setProvider] = useState<'yandex' | 'openfreemap' | 'osm' | 'loading'>(apiKey ? 'loading' : 'openfreemap');
  const [selected, setSelected] = useState<Scooter | null>(null);
  const onSelect = useCallback((scooter: Scooter | null) => { setSelected(scooter); onScooterSelect?.(scooter); }, [onScooterSelect]);
  const yandexReady = useCallback(() => setProvider('yandex'), []);
  const yandexFallback = useCallback(() => setProvider('openfreemap'), []);
  const fallback = useCallback(() => setProvider('osm'), []);

  useEffect(() => {
    setProvider(apiKey ? 'loading' : 'openfreemap');
  }, [apiKey]);

  return (
    <div className="map-canvas-wrap">
      {(provider === 'loading' || provider === 'yandex') && apiKey && <YandexMap scooters={scooters} onSelect={onSelect} onFallback={yandexFallback} onReady={yandexReady} userPosition={userPosition} routePoints={routePoints} />}
      {provider === 'openfreemap' && <OpenFreeMap scooters={scooters} onSelect={onSelect} onFallback={fallback} userPosition={userPosition} routePoints={routePoints} />}
      {provider === 'osm' && <OSMMap scooters={scooters} onSelect={onSelect} userPosition={userPosition} routePoints={routePoints} />}
      {provider === 'loading' && <div className="map-loading">Yandex xaritasi yuklanmoqda…</div>}
      <div className="map-provider-badge">
        {provider === 'yandex' ? 'Yandex Maps' : provider === 'osm' ? 'OpenStreetMap' : provider === 'loading' ? 'Yandex xaritasi yuklanmoqda…' : 'OpenFreeMap · MapLibre'}
      </div>
      {selected && (
        <div className="map-selection">
          <button aria-label="Yopish" onClick={() => setSelected(null)}>×</button>
          <b>{selected.scooter_code}</b>
          <span>{selected.model} · 🔋 {selected.battery}%</span>
          <span>{selected.status === 'available' ? 'Hozir ijaraga olish mumkin' : selected.status === 'rented' ? 'Hozir ijarada' : selected.status === 'maintenance' ? 'Texnik xizmatda' : 'Hozircha aloqa yo‘q'}</span>
        </div>
      )}
    </div>
  );
}
