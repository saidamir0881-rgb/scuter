'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { CreditCard, LocateFixed, LogOut, Pause, Play, RefreshCw } from 'lucide-react';
import { clearDemoAccount, DemoAccount, getDemoAccount } from '../../lib/demo-account';
import { apiFetch, apiLogout, usesLocalDemo } from '../../lib/api';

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

const SAMPLE_SCOOTERS: Scooter[] = [
  { id: 'scooter-023', scooter_code: 'SAM-023', model: 'Elektr samokat', battery: 93, latitude: 41.311, longitude: 69.273, status: 'available' },
  { id: 'scooter-057', scooter_code: 'SAM-057', model: 'Elektr samokat', battery: 78, latitude: 41.321, longitude: 69.270, status: 'available' },
  { id: 'scooter-104', scooter_code: 'SAM-104', model: 'Elektr samokat', battery: 65, latitude: 41.299, longitude: 69.264, status: 'available' },
  { id: 'scooter-118', scooter_code: 'SAM-118', model: 'Elektr samokat', battery: 88, latitude: 41.308, longitude: 69.248, status: 'available' },
  { id: 'scooter-206', scooter_code: 'SAM-206', model: 'Elektr samokat', battery: 52, latitude: 41.323, longitude: 69.260, status: 'available' },
  { id: 'scooter-311', scooter_code: 'SAM-311', model: 'Elektr samokat', battery: 41, latitude: 41.299, longitude: 69.280, status: 'available' },
  { id: 'scooter-422', scooter_code: 'SAM-422', model: 'Elektr samokat', battery: 91, latitude: 41.315, longitude: 69.250, status: 'available' },
  { id: 'scooter-508', scooter_code: 'SAM-508', model: 'Elektr samokat', battery: 74, latitude: 41.304, longitude: 69.269, status: 'available' },
  { id: 'scooter-610', scooter_code: 'SAM-610', model: 'Elektr samokat', battery: 82, latitude: 41.337, longitude: 69.280, status: 'available' },
  { id: 'scooter-722', scooter_code: 'SAM-722', model: 'Elektr samokat', battery: 59, latitude: 41.286, longitude: 69.266, status: 'available' },
  { id: 'scooter-835', scooter_code: 'SAM-835', model: 'Elektr samokat', battery: 97, latitude: 41.310, longitude: 69.310, status: 'available' },
  { id: 'scooter-946', scooter_code: 'SAM-946', model: 'Elektr samokat', battery: 68, latitude: 41.283, longitude: 69.250, status: 'available' },
  { id: 'scooter-1001', scooter_code: 'SAM-1001', model: 'Elektr samokat', battery: 86, latitude: 41.339, longitude: 69.267, status: 'available' },
  { id: 'scooter-1002', scooter_code: 'SAM-1002', model: 'Elektr samokat', battery: 72, latitude: 41.281, longitude: 69.267, status: 'available' },
  { id: 'scooter-1003', scooter_code: 'SAM-1003', model: 'Elektr samokat', battery: 95, latitude: 41.310, longitude: 69.309, status: 'available' },
  { id: 'scooter-1004', scooter_code: 'SAM-1004', model: 'Elektr samokat', battery: 64, latitude: 41.310, longitude: 69.225, status: 'available' },
  { id: 'scooter-1005', scooter_code: 'SAM-1005', model: 'Elektr samokat', battery: 81, latitude: 41.334, longitude: 69.296, status: 'available' },
  { id: 'scooter-1006', scooter_code: 'SAM-1006', model: 'Elektr samokat', battery: 57, latitude: 41.286, longitude: 69.239, status: 'available' },
];

const CENTER = { latitude: 41.31, longitude: 69.267 };
const EXTRA_SCOOTERS: Scooter[] = Array.from({ length: 30 }, (_, index) => {
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  const radiusMeters = 900 + 4700 * Math.sqrt((index + 0.5) / 30);
  const latitude = CENTER.latitude + (radiusMeters / 111320) * Math.sin(angle);
  const longitude = CENTER.longitude + (radiusMeters / (111320 * Math.cos(CENTER.latitude * Math.PI / 180))) * Math.cos(angle);
  const code = 2001 + index;
  return { id: `scooter-${code}`, scooter_code: `SAM-${code}`, model: 'Elektr samokat', battery: 55 + (index * 17) % 45, latitude, longitude, status: 'available' };
});
const SAMPLE_INVENTORY = [...SAMPLE_SCOOTERS, ...EXTRA_SCOOTERS];

function formatDuration(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainder = safeSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function rentalSeconds(rental: any, now: number) {
  const end = rental.paused_at ? new Date(rental.paused_at).getTime() : now;
  const pausedMs = Number(rental.paused_ms || 0);
  return Math.max(0, Math.floor((end - new Date(rental.start_time).getTime() - pausedMs) / 1000));
}

export default function MapPage() {
  const router = useRouter();
  const [account, setAccount] = useState<DemoAccount | null>(null);
  const [scooters, setScooters] = useState<Scooter[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('available');
  const [message, setMessage] = useState('');
  const [position, setPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [activeRental, setActiveRental] = useState<any>(null);
  const [receipt, setReceipt] = useState<any>(null);
  const [serverTime, setServerTime] = useState(Date.now());
  const shownReceiptId = useRef('');
  const [pricing, setPricing] = useState({unlock_fee:1990,price_per_minute:1000,hourly_price:45000});
  const [tariff, setTariff] = useState<'minute'|'hour'>('minute');
  const [startingRental, setStartingRental] = useState(false);
  const [updatingPause, setUpdatingPause] = useState(false);
  const [showTariffPicker, setShowTariffPicker] = useState(false);

  const selectScooterOnMap = useCallback((scooter: Scooter | null) => {
    if (!scooter || scooter.status !== 'available') return;
    setSelectedId(scooter.id);
    setTariff('minute');
    setShowTariffPicker(true);
    setFilter('all');
  }, []);

  const loadScooters = useCallback(async () => {
    try {
      const result = await apiFetch<{data:Scooter[];mode?:string}>('/scooters');
      const records = Array.isArray(result.data) ? result.data as Scooter[] : [];
      setScooters(records);
      const qrCode = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('scooter');
      setSelectedId((current) => records.find((s) => s.scooter_code === qrCode)?.id || current || records.find((s) => s.status === 'available')?.id || '');
      setMessage(usesLocalDemo() ? 'Brauzer demo rejimi · mablag‘ va ijara faqat shu qurilmada saqlanadi.' : result.mode === 'demo' ? 'Demo rejimi · xaritadagi samokatlar sinov uchun.' : '');
    } catch {
      setMessage('Samokatlar yuklanmadi. Backend va ma’lumotlar bazasini tekshiring.');
    }
  }, []);

  useEffect(() => {
    const signedInAccount = getDemoAccount();
    if (!signedInAccount) {
      const destination = `${window.location.pathname}${window.location.search}`;
      router.replace(`/register?next=${encodeURIComponent(destination)}`);
      return;
    }
    setAccount(signedInAccount);
    void loadScooters();
    void apiFetch<{data:{unlock_fee:number;price_per_minute:number;hourly_price:number}}>('/pricing').then(({data})=>setPricing(data)).catch(()=>{});
    void apiFetch<{data: DemoAccount}>('/me').then(({data}) => { setAccount(data); saveAccount(data); }).catch(() => { clearDemoAccount(); router.replace('/login'); });
    void refreshRental();
    const timer = window.setInterval(() => setServerTime(Date.now()), 1000);
    const poll = window.setInterval(() => { void refreshRental(); void apiFetch<{data: DemoAccount}>('/me').then(({data}) => { setAccount(data); saveAccount(data); }).catch(() => {}); }, 5000);
    return () => { window.clearInterval(timer); window.clearInterval(poll); };
  }, [loadScooters, router]);

  async function refreshRental() {
    try {
      const result = await apiFetch<{data:any}>('/rentals/current');
      if (!result.data) { setActiveRental(null); return; }
      if (result.data.status === 'active') setActiveRental(result.data);
      else { setActiveRental(null); if (result.data.auto_ended && shownReceiptId.current !== result.data.id) { shownReceiptId.current = result.data.id; setReceipt(result.data); void loadScooters(); } }
    } catch { /* transient refresh error */ }
  }

  const visibleScooters = useMemo(() => {
    if (activeRental) return scooters.filter((scooter) => scooter.id === activeRental.scooter_id);
    const matches = scooters
      .filter((scooter) => (position ? scooter.status === 'available' : filter === 'all' || scooter.status === filter)
        && `${scooter.scooter_code} ${scooter.model}`.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => position ? distance(position, a) - distance(position, b) : 0);
    return position ? matches.slice(0, 8) : matches;
  }, [activeRental, filter, position, query, scooters]);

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
    void apiLogout();
    clearDemoAccount();
    router.replace('/login');
  }

  async function startRental() {
    if (!selectedId || startingRental) return;
    setStartingRental(true);
    try {
      const result = await apiFetch<{data:any;message?:string}>('/rentals/start', {method:'POST',body:JSON.stringify({scooter_id:selectedId,tariff})});
      setActiveRental(result.data); setShowTariffPicker(false); setMessage(result.message || 'Ijara boshlandi.'); setReceipt(null); await loadScooters();
      const me = await apiFetch<{data:DemoAccount}>('/me'); setAccount(me.data); saveAccount(me.data);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Ijara boshlanmadi.'); }
    finally { setStartingRental(false); }
  }

  async function endRental() {
    if (!activeRental) return;
    try {
      const result = await apiFetch<{data:any}>('/rentals/end', {method:'POST',body:JSON.stringify({rental_id:activeRental.id})});
      shownReceiptId.current = result.data.id; setReceipt(result.data); setActiveRental(null); await loadScooters();
      const me = await apiFetch<{data:DemoAccount}>('/me'); setAccount(me.data); saveAccount(me.data);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Ijarani tugatib bo‘lmadi.'); }
  }

  async function toggleRentalPause() {
    if (!activeRental || updatingPause) return;
    setUpdatingPause(true);
    try {
      const action = activeRental.paused_at ? 'resume' : 'pause';
      const result = await apiFetch<{data:any}>(`/rentals/pause`, {method:'POST',body:JSON.stringify({rental_id:activeRental.id,action})});
      setActiveRental(result.data);
      setMessage(action === 'pause' ? 'Ijara pauza qilindi. Pauza paytida haq olinmaydi.' : 'Ijara davom etmoqda.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Ijara holatini o‘zgartirib bo‘lmadi.'); }
    finally { setUpdatingPause(false); }
  }

  if (!account) return <main className="app-shell"><div className="notice">Hisob tekshirilmoqda…</div></main>;

  const activeRentalSeconds = activeRental ? rentalSeconds(activeRental, serverTime) : 0;
  const activeRentalCost = !activeRental ? 0 : activeRental.tariff === 'hour'
    ? Number(activeRental.total_price)
    : Number(activeRental.unlock_fee) + Math.floor(activeRentalSeconds * Number(activeRental.price_per_minute) / 60);
  const activeRentalBalance = !activeRental ? 0 : activeRental.tariff === 'hour'
    ? Number(activeRental.balance)
    : Math.max(0, Number(activeRental.balance) - Math.max(0, activeRentalCost - Number(activeRental.total_price)));

  return (
    <main className="app-shell">
      <header className="app-topbar">
        <Link href="/map" className="app-brand"><span className="app-brand-mark">S</span> SCOOTER</Link>
        <div className="app-header-actions">
          <Link className="app-wallet-link" href="/wallet"><CreditCard size={17}/><span>{(activeRental ? activeRentalBalance : account.balance).toLocaleString('uz-UZ')} so‘m<small>Demo pul qo‘shish</small></span></Link>
          <div className="app-account"><span>{account.name}</span><button type="button" onClick={signOut} aria-label="Chiqish"><LogOut size={18}/></button></div>
        </div>
      </header>

      <section className="app-content">
        <div className="app-heading">
          <div><div className="eyebrow">TOSHKENT · SAMOKATLAR</div><h1>Eng yaqin samokatlar</h1></div>
          <button className="app-location-button" type="button" onClick={locate}><LocateFixed size={18}/> Joylashuvim</button>
        </div>
        <div className="app-map-layout">
          <aside className="app-scooter-panel">
            <div className="app-panel-title"><div><strong>{activeRental ? 'Faol ijara' : 'Yaqin samokatlar'}</strong><span>{activeRental ? 'Boshqa samokatlar yashirildi' : position ? `${visibleScooters.length} ta eng yaqin samokat` : `${visibleScooters.filter((s)=>s.status==='available').length} ta mavjud`}</span></div><button type="button" onClick={() => void loadScooters()} aria-label="Yangilash"><RefreshCw size={17}/></button></div>
            {!activeRental && <><input className="map-search" placeholder="Samokat kodini qidirish" value={query} onChange={(event) => setQuery(event.target.value)}/>
            <select className="map-search" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Samokat holati">
              <option value="available">Mavjud samokatlar</option><option value="all">Barchasi</option><option value="rented">Ijarada</option><option value="offline">Aloqasiz</option>
            </select></>}
            {message && <p className="app-status-message">{message}</p>}
            {visibleScooters.length ? visibleScooters.slice(0, 8).map((scooter) => (
              <article className={`app-scooter-row ${selectedId===scooter.id?'app-scooter-row-selected':''}`} key={scooter.id}>
                <button type="button" className="app-scooter-icon" onClick={()=>selectScooterOnMap(scooter)} aria-label={`${scooter.scooter_code} tarifini tanlash`}>🛴</button><button type="button" className="app-scooter-info" onClick={()=>selectScooterOnMap(scooter)}><strong>{scooter.scooter_code}</strong><span>{scooter.model} · 🔋 {scooter.battery}%</span></button>
                <span className="app-distance">{position ? formatDistance(distance(position, scooter)) : labels[scooter.status] || scooter.status}</span>
              </article>
            )) : <div className="app-empty"><span>🛴</span><strong>Samokat topilmadi</strong><p>Qidiruv yoki holat filtrini o‘zgartirib ko‘ring.</p></div>}
            <div className="app-zone-legend"><span><i className="ride-dot"/> Oq hudud — yurish mumkin</span><span><i className="no-ride-dot"/> Qizil — yurish mumkin emas</span><span><i className="parking-dot"/> Samokat turargohi</span></div>
            {!activeRental && <Link className="app-pricing-link" href="/pricing">Tarif: {pricing.unlock_fee.toLocaleString('uz-UZ')} so‘m boshlash + {pricing.price_per_minute.toLocaleString('uz-UZ')} so‘m / daqiqa</Link>}
          </aside>
          <div className="app-map-box">
            <ScooterMap scooters={visibleScooters} onScooterSelect={selectScooterOnMap} userPosition={position}/>
            <div className="app-zone-chip"><span><i className="ride-dot"/> Oq hudud</span><span><i className="no-ride-dot"/> Taqiqlangan</span><span><i className="parking-dot"/> Turargohlar</span></div>
            <section className="app-ride-sheet" aria-label="Tanlangan samokat">
              <div className="app-sheet-handle"/>
              {activeRental ? <><div className="app-selected-scooter"><span>🛴</span><div><strong>{activeRental.scooter_code}</strong><small>{activeRental.paused_at?'Pauzada':'Ijara davom etmoqda'} · {activeRental.tariff==='hour'?'Soatlik tarif':'Daqiqalik tarif'}</small></div></div><div className="rental-live-stats"><div><small>VAQT</small><strong>{formatDuration(activeRentalSeconds)}</strong></div><div><small>{activeRental.tariff==='hour'?'OLDINDAN TO‘LANGAN':'JORIY XARAJAT'}</small><strong>{activeRentalCost.toLocaleString('uz-UZ')} <small>so‘m</small></strong></div></div><div className="app-sheet-prices"><span>Qolgan balans</span><strong>{activeRentalBalance.toLocaleString('uz-UZ')} so‘m</strong></div>{activeRental.tariff==='hour'&&<p className="rental-tariff-hint">Soatlik tarif oldindan to‘langan. Pauza vaqti 60 daqiqaga kirmaydi.</p>}<div className="rental-actions"><button className="rental-pause-button" type="button" disabled={updatingPause} onClick={()=>void toggleRentalPause()}>{activeRental.paused_at?<><Play size={16}/> Davom ettirish</>:<><Pause size={16}/> Pauza qilish</>}</button><button className="rental-stop-button" type="button" onClick={()=>void endRental()}>To‘xtatish</button></div></>
              : <>{visibleScooters.find((s)=>s.id===selectedId) ? <><div className="app-selected-scooter"><span>🛴</span><div><strong>{visibleScooters.find((s)=>s.id===selectedId)?.scooter_code}</strong><small>🔋 {visibleScooters.find((s)=>s.id===selectedId)?.battery}% · Ijaraga tayyor</small></div></div><button className="app-scan-button" type="button" onClick={()=>setShowTariffPicker(true)}>Tarifni tanlash</button></> : <div className="app-selected-scooter"><span>🛴</span><div><strong>Samokatni tanlang</strong><small>Xaritadagi yoki ro‘yxatdagi samokatni bosing</small></div></div>}</>}
            </section>
          </div>
        </div>
      </section>
      {showTariffPicker && !activeRental && <div className="modal-backdrop tariff-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setShowTariffPicker(false);}}><section className="receipt-card tariff-dialog" role="dialog" aria-modal="true" aria-labelledby="tariff-title"><button className="receipt-close" type="button" onClick={()=>setShowTariffPicker(false)} aria-label="Yopish">×</button><div className="eyebrow">SCOOTER RENT · IJARA</div><h2 id="tariff-title">{visibleScooters.find((s)=>s.id===selectedId)?.scooter_code || 'Samokat'} tarifini tanlang</h2><p className="tariff-balance">Balansingiz <b>{Number(account.balance).toLocaleString('uz-UZ')} so‘m</b></p><div className="rental-tariff-options" role="group" aria-label="Ijara tarifini tanlang"><button type="button" className={`rental-tariff-option ${tariff==='minute'?'selected':''}`} onClick={()=>setTariff('minute')}><strong>Daqiqalik</strong><small>Ochish {pricing.unlock_fee.toLocaleString('uz-UZ')} so‘m + har daqiqa {pricing.price_per_minute.toLocaleString('uz-UZ')} so‘m</small><small>Boshlash uchun kamida {(pricing.unlock_fee+pricing.price_per_minute).toLocaleString('uz-UZ')} so‘m kerak</small></button><button type="button" className={`rental-tariff-option ${tariff==='hour'?'selected':''}`} onClick={()=>setTariff('hour')}><strong>Soatlik · 60 daqiqa</strong><small>Jami {(pricing.unlock_fee+pricing.hourly_price).toLocaleString('uz-UZ')} so‘m, oldindan to‘lanadi</small></button></div><p className="rental-tariff-hint">{tariff==='minute'?'Ochish haqi hozir yechiladi, so‘ng to‘liq daqiqalar hisoblanadi.':'60 daqiqalik ijara haqi boshlashda yechiladi.'}</p>{Number(account.balance)<(tariff==='minute'?pricing.unlock_fee+pricing.price_per_minute:pricing.unlock_fee+pricing.hourly_price)?<><p className="tariff-insufficient">Tanlangan tarifni boshlash uchun balans yetarli emas.</p><Link className="btn app-auth-submit" href="/wallet">Demo balansni to‘ldirish</Link></>:<button className="app-scan-button" type="button" disabled={startingRental || !visibleScooters.find((s)=>s.id===selectedId && s.status==='available')} onClick={()=>void startRental()}>{startingRental?'Samokat yoqilmoqda…':'Yoqishni boshlash'}</button>}</section></div>}
      {receipt && <div className="modal-backdrop" role="presentation"><section className="receipt-card" role="dialog" aria-modal="true"><button className="receipt-close" onClick={()=>setReceipt(null)} aria-label="Yopish">×</button><div className="eyebrow">SCOOTER RENT · DEMO</div><h2>Ijara yakunlandi</h2><p>Samokat: <b>{receipt.scooter_code}</b></p><p>Boshlanish: <b>{new Date(receipt.start_time).toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'})}</b></p><p>Tugash: <b>{new Date(receipt.end_time).toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'})}</b></p><p>Davomiyligi: <b>{receipt.duration_minutes} daqiqa</b></p><p>Boshlang‘ich to‘lov: <b>{Number(receipt.unlock_fee).toLocaleString('uz-UZ')} so‘m</b></p><p>Ijara narxi: <b>{Number(receipt.rental_price).toLocaleString('uz-UZ')} so‘m</b></p><p>Jami: <b>{Number(receipt.total_price).toLocaleString('uz-UZ')} so‘m</b></p><p>Qolgan balans: <b>{Number(receipt.balance).toLocaleString('uz-UZ')} so‘m</b></p><strong>Rahmat, bizni tanlaganingiz uchun!</strong><Link className="btn app-auth-submit" href="/map" onClick={()=>setReceipt(null)}>Bosh sahifaga qaytish</Link></section></div>}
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

function saveAccount(account: DemoAccount) {
  if (typeof window !== 'undefined') window.localStorage.setItem('scooter-demo-account', JSON.stringify(account));
}
