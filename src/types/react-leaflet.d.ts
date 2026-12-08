declare module 'react-leaflet' {
  import type { ComponentType } from 'react';
  import type { Map as LeafletMap } from 'leaflet';
  export const MapContainer: ComponentType<any>;
  export const TileLayer: ComponentType<any>;
  export const Marker: ComponentType<any>;
  export const Popup: ComponentType<any>;
  export const Polygon: ComponentType<any>;
  export const Polyline: ComponentType<any>;
  export function useMap(): LeafletMap;
}
