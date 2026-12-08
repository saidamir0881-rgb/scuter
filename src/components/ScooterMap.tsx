'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Popup, Polygon, useMap } from 'react-leaflet';

type Scooter = {
  id: string;
  scooter_code: string;
  model: string;
  battery: number;
  latitude: number;
  longitude: number;
  status: string;
};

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

function OSMMap({ scooters }: { scooters: Scooter[] }) {
  return (
    <MapContainer center={[41.2995, 69.2401]} zoom={13} style={{ height: '100%', width: '100%' }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <LocateControl />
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
        >
          <Popup>
            <b>{scooter.scooter_code}</b><br />
            {scooter.model}<br />
            Batareya: {scooter.battery}%<br />
            Holati: {scooter.status === 'available' ? 'Mavjud' : scooter.status}
          </Popup>
        </Marker>
      ))}
      <Polygon positions={[[41.305, 69.27], [41.31, 69.27], [41.31, 69.28], [41.305, 69.28]]} pathOptions={{ color: '#df5944', fillColor: '#df5944', fillOpacity: 0.17 }}>
        <Popup>Namuna NO_RIDE hududi. Rasmiy cheklov emas.</Popup>
      </Polygon>
      <Polygon positions={[[41.285, 69.23], [41.29, 69.23], [41.29, 69.24], [41.285, 69.24]]} pathOptions={{ color: '#e8a735', fillColor: '#e8a735', fillOpacity: 0.17 }}>
        <Popup>Namuna sekin harakat hududi. Rasmiy cheklov emas.</Popup>
      </Polygon>
    </MapContainer>
  );
}

function YandexMap({ scooters, onSelect, onFallback, onReady }: { scooters: Scooter[]; onSelect: (scooter: Scooter | null) => void; onFallback: () => void; onReady: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<YandexMapInstance | null>(null);
  const markersRef = useRef<unknown[]>([]);
  const zoomRef = useRef(12);
  const scootersRef = useRef(scooters);
  const selectRef = useRef(onSelect);
  scootersRef.current = scooters;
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

  useEffect(() => {
    let active = true;
    let map: YandexMapInstance | null = null;
    const timeout = window.setTimeout(onFallback, 12000);

    loadYandex(process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY || '')
      .then((api) => {
        if (!active || !host.current) return;
        map = new api.YMap(host.current, { location: { center: [69.2401, 41.2995], zoom: 12 } });
        map.addChild(new api.YMapDefaultSchemeLayer({ theme: 'light' }));
        map.addChild(new api.YMapDefaultFeaturesLayer({ zIndex: 1800 }));
        mapRef.current = map;
        syncMarkers(api, map);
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
        markersRef.current.forEach((marker) => map!.removeChild(marker));
        markersRef.current = [];
        map.destroy();
      }
      mapRef.current = null;
    };
  }, [onFallback, onReady, syncMarkers]);

  useEffect(() => {
    const api = window.ymaps3;
    const map = mapRef.current;
    if (api && map) syncMarkers(api, map);
  }, [scooters, syncMarkers]);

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

function OpenFreeMap({ scooters, onSelect, onFallback }: { scooters: Scooter[]; onSelect: (scooter: Scooter | null) => void; onFallback: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('maplibre-gl').Map | null>(null);
  const markersRef = useRef<import('maplibre-gl').Marker[]>([]);
  const scootersRef = useRef(scooters);
  const selectRef = useRef(onSelect);
  scootersRef.current = scooters;
  selectRef.current = onSelect;

  useEffect(() => {
    let active = true;
    let loaded = false;
    let map: import('maplibre-gl').Map | null = null;
    const timeout = window.setTimeout(() => { if (active && !loaded) onFallback(); }, 12000);

    import('maplibre-gl').then(({ Map, NavigationControl, GeolocateControl, Marker }) => {
      if (!active || !host.current) return;
      map = new Map({ container: host.current, style: 'https://tiles.openfreemap.org/styles/liberty', center: [69.2401, 41.2995], zoom: 12 });
      map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
      map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
      map.on('load', () => {
        if (!map || !active) return;
        loaded = true;
        window.clearTimeout(timeout);
        const zones = {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: { color: '#df5944' }, geometry: { type: 'Polygon', coordinates: [[[69.27, 41.305], [69.27, 41.31], [69.28, 41.31], [69.28, 41.305], [69.27, 41.305]]] } },
            { type: 'Feature', properties: { color: '#e8a735' }, geometry: { type: 'Polygon', coordinates: [[[69.23, 41.285], [69.23, 41.29], [69.24, 41.29], [69.24, 41.285], [69.23, 41.285]]] } },
          ],
        } as const;
        map.addSource('scooter-zones', { type: 'geojson', data: zones as never });
        map.addLayer({ id: 'scooter-zones-fill', type: 'fill', source: 'scooter-zones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.18 } });
        map.addLayer({ id: 'scooter-zones-line', type: 'line', source: 'scooter-zones', paint: { 'line-color': ['get', 'color'], 'line-width': 2 } });
        syncMarkers(Marker, map, markersRef.current, scootersRef.current, (scooter) => selectRef.current(scooter));
      });
      mapRef.current = map;
    }).catch(() => { if (active) onFallback(); });

    return () => {
      active = false;
      window.clearTimeout(timeout);
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map?.remove();
      mapRef.current = null;
    };
  }, [onFallback]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.isStyleLoaded()) {
      import('maplibre-gl').then(({ Marker }) => syncMarkers(Marker, map, markersRef.current, scooters, onSelect));
    }
  }, [scooters, onSelect]);

  return <div ref={host} className="openfreemap-canvas" />;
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

export default function ScooterMap({ scooters }: { scooters: Scooter[] }) {
  const apiKey = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY;
  const [provider, setProvider] = useState<'yandex' | 'openfreemap' | 'osm' | 'loading'>(apiKey ? 'loading' : 'openfreemap');
  const [selected, setSelected] = useState<Scooter | null>(null);
  const onSelect = useCallback((scooter: Scooter | null) => setSelected(scooter), []);
  const yandexReady = useCallback(() => setProvider('yandex'), []);
  const yandexFallback = useCallback(() => setProvider('openfreemap'), []);
  const fallback = useCallback(() => setProvider('osm'), []);

  useEffect(() => {
    setProvider(apiKey ? 'loading' : 'openfreemap');
  }, [apiKey]);

  return (
    <div className="map-canvas-wrap">
      {(provider === 'loading' || provider === 'yandex') && apiKey && <YandexMap scooters={scooters} onSelect={onSelect} onFallback={yandexFallback} onReady={yandexReady} />}
      {provider === 'openfreemap' && <OpenFreeMap scooters={scooters} onSelect={onSelect} onFallback={fallback} />}
      {provider === 'osm' && <OSMMap scooters={scooters} />}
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
