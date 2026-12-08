'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

type Dashboard = { scooters: number; available: number; rented: number; users: number; activeRentals: number; revenue: number };
export default function Admin() {
  const [data, setData] = useState<Dashboard>({ scooters: 0, available: 0, rented: 0, users: 0, activeRentals: 0, revenue: 0 });
  const [notice, setNotice] = useState('Namunaviy ma’lumotlar yuklanmoqda…');
  useEffect(() => { fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/admin/dashboard`).then(r => r.json()).then(result => { setData(result.data); setNotice('Ko‘rsatkichlar namuna ma’lumotlaridan olinadi.'); }).catch(() => setNotice('API ulanmagan.')); }, []);
  return <main className="shell"><header className="topbar"><Link className="brand" href="/">SCOOTER RENT</Link><nav className="nav"><Link href="/map">Xarita</Link></nav></header><div className="dashboard"><aside className="side"><b>Boshqaruv</b>{['Boshqaruv paneli','Samokatlar','Faol ijaralar','Ijara tarixi','Foydalanuvchilar','To‘lovlar','Tranzaksiyalar','Tariflar','Xarita va zonalar','Tahlillar','Sozlamalar'].map((item, index) => <a key={item} href={index === 7 ? '/pricing' : index === 8 ? '/map' : '#'}>{item}</a>)}</aside><section className="dash-main"><div className="eyebrow">SCOOTER RENT · SINOV</div><h1>Boshqaruv paneli</h1><p style={{ color: '#777' }}>Platformaning namunaviy ko‘rsatkichlari</p><div className="notice">{notice}</div><div className="dash-cards">{[['Jami samokatlar', data.scooters], ['Mavjud', data.available], ['Ijarada', data.rented], ['Foydalanuvchilar', data.users], ['Faol ijaralar', data.activeRentals], ['Daromad (sinov)', `${data.revenue.toLocaleString('uz-UZ')} so‘m`]].map(([label, value]) => <article key={String(label)} className="dash-card"><span>{label}</span><strong>{value}</strong></article>)}</div><article className="step"><div className="eyebrow">SINOV HOLATI</div><h3>Namuna ma’lumotlari</h3><p>Admin boshqaruv amallari ushbu sinov versiyada yoqilmagan.</p></article></section></div></main>;
}
