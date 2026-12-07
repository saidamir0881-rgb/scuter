import type { Metadata } from 'next';
import './globals.css';
import 'leaflet/dist/leaflet.css';
import 'maplibre-gl/dist/maplibre-gl.css';
export const metadata: Metadata = { title: 'Scooter Rent — Shaharni erkin kashf eting', description: 'Toshkentda elektr samokat ijarasi' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="uz"><body>{children}</body></html>; }
