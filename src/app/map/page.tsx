'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { CreditCard, LocateFixed, LogOut, RefreshCw } from 'lucide-react';
import { clearDemoAccount, DemoAccount, getDemoAccount } from '../../lib/demo-account';

const ScooterMap = dynamic(() => import('../../components/ScooterMap'), { ssr: false });

type Scooter = {
  id: string;
  scooter_code: string;
  model: string;
  battery: number;
  latitude: number;
  longitude: number;
  status: string;
};

const labels: Record<string, string> = {
  available: 'Mavjud',
  rented: 'Ijarada',
  offline: 'Aloqasiz',
  maintenance: 'Ta’mirda',
};

const DEMO_SCOOTERS: Scooter[] = [
  { id: 'demo-023', scooter_code: 'DEMO-023', model: 'YOTO S4 · demo', battery: 93, latitude: 41.311, longitude: 69.273, status: 'available' },
  { id: 'demo-057', scooter_code: 'DEMO-057', model: 'YOTO S4 · demo', battery: 78, latitude: 41.321, longitude: 69.270, status: 'available' },
  { id: 'demo-104', scooter_code: 'DEMO-104', model: 'YOTO S4 · demo', battery: 65, latitude: 41.299, longitude: 69.264, status: 'available' },
  { id: 'demo-118', scooter_code: 'DEMO-118', model: 'YOTO S4 · demo', battery: 88, latitude: 41.308, longitude: 69.248, status: 'available' },
  { id: 'demo-206', scooter_code: 'DEMO-206', model: 'YOTO S4 · demo', battery: 52, latitude: 41.323, longitude: 69.260, status: 'available' },
  { id: 'demo-311', scooter_code: 'DEMO-311', model: 'YOTO S4 · demo', battery: 41, latitude: 41.299, longitude: 69.280, status: 'available' },
  { id: 'demo-422', scooter_code: 'DEMO-422', model: 'YOTO S4 · demo', battery: 91, latitude: 41.315, longitude: 69.250, status: 'available' },
  { id: 'demo-508', scooter_code: 'DEMO-508', model: 'YOTO S4 · demo', battery: 74, latitude: 41.304, longitude: 69.269, status: 'available' },
  { id: 'demo-610', scooter_code: 'DEMO-610', model: 'YOTO S4 · demo', battery: 82, latitude: 41.337, longitude: 69.280, status: 'available' },
  { id: 'demo-722', scooter_code: 'DEMO-722', model: 'YOTO S4 · demo', battery: 59, latitude: 41.286, longitude: 69.266, status: 'available' },
  { id: 'demo-835', scooter_code: 'DEMO-835', model: 'YOTO S4 · demo', battery: 97, latitude: 41.310, longitude: 69.310, status: 'available' },
  { id: 'demo-946', scooter_code: 'DEMO-946', model: 'YOTO S4 · demo', battery: 68, latitude: 41.283, longitude: 69.250, status: 'available' },
  { id: 'demo-1001', scooter_code: 'DEMO-1001', model: 'YOTO S4 · demo', battery: 86, latitude: 41.339, longitude: 69.267, status: 'available' },
  { id: 'demo-1002', scooter_code: 'DEMO-1002', model: 'YOTO S4 · demo', battery: 72, latitude: 41.281, longitude: 69.267, status: 'available' },
  { id: 'demo-1003', scooter_code: 'DEMO-1003', model: 'YOTO S4 · demo', battery: 95, latitude: 41.310, longitude: 69.309, status: 'available' },
  { id: 'demo-1004', scooter_code: 'DEMO-1004', model: 'YOTO S4 · demo', battery: 64, latitude: 41.310, longitude: 69.225, status: 'available' },
  { id: 'demo-1005', scooter_code: 'DEMO-1005', model: 'YOTO S4 · demo', battery: 81, latitude: 41.334, longitude: 69.296, status: 'available' },
  { id: 'demo-1006', scooter_code: 'DEMO-1006', model: 'YOTO S4 · demo', battery: 57, latitude: 41.286, longitude: 69.239, status: 'available' },
];

export default function MapPage() {
  const router = useRouter();
  const [account, setAccount] = useState<DemoAccount | null>(null);
  const [scooters, setScooters] = useState<Scooter[]>([]);
  const [dataSource, setDataSource] = useState<'demo' | 'yoto'>('demo');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('available');
  const [message, setMessage] = useState('');
  const [position, setPosition] = useState<{ latitude: number; longitude: number } | null>(null);

  const loadScooters = useCallback(async () => {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || '/api'}/scooters`);
      if (!response.ok) throw new Error('Scooter service unavailable');
      const result = await response.json();
      const records = Array.isArray(result.data) ? result.data as Scooter[] : [];
      if (records.length && result.source === 'yoto') {
        setScooters(records);
        setDataSource('yoto');
        setMessage('');
      } else {
        setScooters(DEMO_SCOOTERS);
        setDataSource('demo');
        setMessage('Demo rejim: xaritadagi nuqtalar sinov uchun, haqiqiy YOTO samokatlari emas.');
      }
    } catch {
      setScooters(DEMO_SCOOTERS);
      setDataSource('demo');
      setMessage('Demo rejim: xaritadagi nuqtalar sinov uchun, haqiqiy YOTO samokatlari emas.');
    }
  }, []);

  useEffect(() => {
    const signedInAccount = getDemoAccount();
    if (!signedInAccount) {
      router.replace('/register');
      return;
    }
    setAccount(signedInAccount);
    void loadScooters();
  }, [loadScooters, router]);

  const visibleScooters = useMemo(() => scooters
    .filter((scooter) => (filter === 'all' || scooter.status === filter)
      && `${scooter.scooter_code} ${scooter.model}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => position ? distance(position, a) - distance(position, b) : 0), [filter, position, query, scooters]);

  function locate() {
    if (!navigator.geolocation) {
      setMessage('Bu qurilma joylashuvni aniqlashni qo‘llamaydi.');
      return;
    }
    setMessage('Joylashuv aniqlanmoqda…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPosition({ latitude: coords.latitude, longitude: coords.longitude });
        setMessage('Eng yaqin mavjud samokatlar masofa bo‘yicha saralandi.');
      },
      () => setMessage('Joylashuvni ko‘rish uchun brauzerda ruxsat bering.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function signOut() {
    clearDemoAccount();
    router.replace('/register');
  }

  if (!account) return <main className="app-shell"><div className="notice">Hisob tekshirilmoqda…</div></main>;

  return (
    <main className="app-shell">
      <header className="app-topbar">
        <Link href="/map" className="app-brand"><span className="app-brand-mark">S</span> SCOOTER</Link>
        <div className="app-header-actions">
          <Link className="app-wallet-link" href="/wallet"><CreditCard size={17}/><span>{account.balance.toLocaleString('uz-UZ')} so‘m<small>Balansni to‘ldirish</small></span></Link>
          <div className="app-account"><span>{account.name}</span><button type="button" onClick={signOut} aria-label="Chiqish"><LogOut size={18}/></button></div>
        </div>
      </header>

      <section className="app-content">
        <div className="app-heading">
          <div><div className="eyebrow">TOSHKENT · SAMOKATLAR</div><h1>Eng yaqin samokatlar</h1><span className={`app-mode-badge ${dataSource === 'yoto' ? 'is-live' : ''}`}>{dataSource === 'yoto' ? 'YOTO ma’lumotlari' : 'DEMO · haqiqiy joylashuv emas'}</span></div>
          <button className="app-location-button" type="button" onClick={locate}><LocateFixed size={18}/> Joylashuvim</button>
        </div>
        <div className="app-map-layout">
          <aside className="app-scooter-panel">
            <div className="app-panel-title"><div><strong>Yaqin samokatlar</strong><span>{visibleScooters.length} ta mavjud</span></div><button type="button" onClick={() => void loadScooters()} aria-label="Yangilash"><RefreshCw size={17}/></button></div>
            <input className="map-search" placeholder="Samokat kodini qidirish" value={query} onChange={(event) => setQuery(event.target.value)}/>
            <select className="map-search" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Samokat holati">
              <option value="available">Mavjud samokatlar</option><option value="all">Barchasi</option><option value="rented">Ijarada</option><option value="offline">Aloqasiz</option>
            </select>
            {message && <p className="app-status-message">{message}</p>}
            {visibleScooters.length ? visibleScooters.slice(0, 8).map((scooter) => (
              <article className="app-scooter-row" key={scooter.id}>
                <span className="app-scooter-icon">🛴</span><div className="app-scooter-info"><strong>{scooter.scooter_code}</strong><span>{scooter.model} · 🔋 {scooter.battery}%</span></div>
                <span className="app-distance">{position ? formatDistance(distance(position, scooter)) : labels[scooter.status] || scooter.status}</span>
              </article>
            )) : <div className="app-empty"><span>🛴</span><strong>Samokat topilmadi</strong><p>Qidiruv yoki holat filtrini o‘zgartirib ko‘ring.</p></div>}
            <div className="app-zone-legend"><span><i className="ride-dot"/> Yashil — yurish mumkin</span><span><i className="no-ride-dot"/> Qizil — yurish mumkin emas</span></div>
            <Link className="app-pricing-link" href="/pricing">Tarif: 1 900 so‘m boshlash + 1 000 so‘m / daqiqa</Link>
          </aside>
          <div className="app-map-box">
            <ScooterMap scooters={visibleScooters}/>
            <div className="app-zone-chip"><span><i className="ride-dot"/> Yurish mumkin</span><span><i className="no-ride-dot"/> Taqiqlangan</span></div>
            <section className="app-ride-sheet" aria-label="Tanlangan samokat">
              <div className="app-sheet-handle"/>
              {visibleScooters[0] ? <div className="app-selected-scooter"><span>🛴</span><div><strong>{visibleScooters[0].scooter_code}</strong><small>🔋 {visibleScooters[0].battery}% · {position ? formatDistance(distance(position, visibleScooters[0])) : 'Yaqiningizda'}</small></div></div> : <div className="app-selected-scooter"><span>🛴</span><div><strong>Samokatni tanlang</strong><small>Boshqa samokat qidirib ko‘ring</small></div></div>}
              <div className="app-sheet-prices"><span>1 000 so‘m <small>/ daqiqa</small></span><span>1 900 so‘m <small>boshlash</small></span></div>
              <button className="app-scan-button" type="button" disabled>YOTO XIZMATI ULANMAGAN</button>
            </section>
          </div>
        </div>
      </section>
    </main>
  );
}

function distance(from: { latitude: number; longitude: number }, to: Scooter) {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(to.latitude - from.latitude), dLon = radians(to.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}
