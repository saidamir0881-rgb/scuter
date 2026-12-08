import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function Pricing() {
  return (
    <main className="app-shell">
      <header className="app-topbar">
        <Link className="app-brand" href="/map"><span className="app-brand-mark">S</span> SCOOTER</Link>
        <Link className="app-text-link" href="/map"><ArrowLeft size={16}/> Xarita</Link>
      </header>
      <section className="pricing-shell">
        <div className="eyebrow">ANIQ VA SHAFFOF TARIF</div>
        <h1>Safar uchun to‘lov</h1>
        <p>Samokatni ochish narxi va safar davomiyligi bo‘yicha hisoblanadi.</p>
        <div className="pricing-cards">
          <article><span>SAFARNI BOSHLASH</span><strong>1 900 <small>so‘m</small></strong><p>Samokat qulfini ochish uchun bir martalik to‘lov.</p></article>
          <article><span>HAR BIR DAQIQA</span><strong>1 000 <small>so‘m</small></strong><p>Safar davomida har bir daqiqa uchun.</p></article>
        </div>
        <div className="pricing-example"><span>10 daqiqalik safar</span><strong>11 900 so‘m</strong><small>1 900 so‘m boshlash + 10 × 1 000 so‘m</small></div>
        <Link className="btn btn-dark" href="/map">Eng yaqin samokatlarni ko‘rish</Link>
      </section>
    </main>
  );
}
