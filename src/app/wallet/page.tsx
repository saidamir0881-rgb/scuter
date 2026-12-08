'use client';
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { addDemoBalance, clearDemoAccount, DemoAccount, getDemoAccount } from '../../lib/demo-account';

const ScooterMap = dynamic(() => import('../../components/ScooterMap'), { ssr: false });
type Scooter = { id: string; scooter_code: string; model: string; battery: number; latitude: number; longitude: number; status: string };
const cardNumber = process.env.NEXT_PUBLIC_PAYMENT_CARD_NUMBER || '';
export default function Wallet() {
  const router = useRouter();
  const [account, setAccount] = useState<DemoAccount | null>(null);
  const [message, setMessage] = useState('');
  const [scooters, setScooters] = useState<Scooter[]>([]);
  const [position, setPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationMessage, setLocationMessage] = useState('Joylashuvni ko‘rish uchun ruxsat bering.');
  useEffect(() => { const current = getDemoAccount(); if (!current) router.replace('/login'); else setAccount(current); fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/scooters`).then(r => r.json()).then(x => setScooters(x.data || [])).catch(() => setLocationMessage('Samokatlar yuklanmadi. Backend ishga tushganini tekshiring.')); }, [router]);
  function locate() {
    if (!navigator.geolocation) { setLocationMessage('Ushbu brauzer joylashuvni qo‘llamaydi.'); return; }
    setLocationMessage('Joylashuv aniqlanmoqda…');
    navigator.geolocation.getCurrentPosition(({ coords }) => { setPosition({ latitude: coords.latitude, longitude: coords.longitude }); setLocationMessage('Joylashuvingiz aniqlandi. Eng yaqin samokatlar masofa bo‘yicha saralandi.'); }, () => setLocationMessage('Joylashuv olinmadi. Brauzer sozlamalarida ruxsat bering.'), { enableHighAccuracy: true, timeout: 10000 });
  }
  const nearby = [...scooters].sort((a, b) => position ? distance(position, a) - distance(position, b) : (a.status === 'available' ? -1 : 1));
  function topUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get('amount'));
    if (!Number.isInteger(amount) || amount < 10000 || amount > 2000000) { setMessage('Miqdor 10 000 dan 2 000 000 so‘mgacha bo‘lishi kerak.'); return; }
    const balance = addDemoBalance(amount);
    setAccount((current) => current ? { ...current, balance } : current);
    setMessage(`${amount.toLocaleString('uz-UZ')} so‘m sinov balansiga qo‘shildi. Haqiqiy pul o‘tkazilmadi.`);
  }
  function logout() { clearDemoAccount(); router.replace('/login'); }
  if (!account) return <main className="shell"><div className="notice">Hisob yuklanmoqda…</div></main>;
  return <main className="shell"><header className="topbar"><Link className="brand" href="/">SCOOTER RENT</Link><div style={{display:'flex',gap:10,alignItems:'center'}}><span>{account.name}</span><button className="btn btn-light" onClick={logout}>Chiqish</button></div></header><section className="page-title"><div className="eyebrow">SHAXSIY KABINET</div><h1 style={{fontSize:48}}>Hamyon</h1><p className="section-lede">Salom, {account.name}. Sinov balansingiz va to‘ldirish oynasi.</p></section><section className="steps" style={{gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))'}}><article className="step"><div className="eyebrow">JORIY BALANS</div><h2 style={{fontSize:38}}>{account.balance.toLocaleString('uz-UZ')} so‘m</h2><p>Balans faqat shu brauzerda saqlanadi.</p></article><article className="step"><div className="eyebrow">BALANSNI TO‘LDIRISH</div><form onSubmit={topUp}><label htmlFor="amount">Summa (so‘m)</label><input id="amount" name="amount" type="number" min="10000" max="2000000" step="1000" defaultValue="50000" required/><button className="btn" style={{width:'100%'}}>Sinov balansni to‘ldirish</button></form></article></section><section className="auth-card" style={{maxWidth:620,margin:'24px 0'}}><div className="eyebrow">KARTA ORQALI TO‘LOV UCHUN</div><h2>Karta ma’lumotlari</h2>{cardNumber ? <p style={{fontSize:22,fontWeight:800,letterSpacing:2}}>{cardNumber}</p> : <p style={{color:'#75796f'}}>Karta raqami kiritilmagan. `.env` faylida `NEXT_PUBLIC_PAYMENT_CARD_NUMBER` qiymatini to‘ldiring.</p>}<p style={{fontSize:13,color:'#75796f',lineHeight:1.5}}>Bu sinov sahifa to‘lovni qayta ishlamaydi va karta orqali pul qabul qilmaydi. To‘lov integratsiyasi keyin ulanadi.</p></section><section className="section"><div className="section-head"><div><div className="eyebrow">YAQINDAGI SAMOKATLAR</div><h2>Joylashuvingiz atrofida</h2><p className="section-lede">Brauzer joylashuvingiz samokatlarni masofaga qarab saralash uchun ishlatiladi.</p></div><button className="btn btn-dark" onClick={locate}>Mening joylashuvimni olish</button></div><div className="notice">{locationMessage}</div><div className="map-box" style={{height:380,marginBottom:20}}><ScooterMap scooters={scooters}/></div><div className="steps" style={{gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))'}}>{nearby.slice(0,6).map(s=><article className="step" key={s.id}><b>{s.scooter_code} · {s.model}</b><p style={{marginTop:8}}>🔋 {s.battery}% · {s.status === 'available' ? 'Mavjud' : s.status}</p><p>{position ? `${formatDistance(distance(position, s))} masofada` : 'Masofani aniqlash uchun joylashuvni yoqing'}</p></article>)}</div></section>{message && <div className="notice">{message}</div>}<Link className="btn btn-light" href="/map">Xaritaga qaytish</Link></main>;
}

function distance(from: { latitude: number; longitude: number }, to: Scooter) {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(to.latitude - from.latitude), dLon = radians(to.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function formatDistance(meters: number) { return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`; }
