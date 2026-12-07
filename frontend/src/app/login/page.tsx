'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { saveDemoAccount } from '../../lib/demo-account';

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [message, setMessage] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const password = String(form.get('password'));
    const name = String(form.get('name') || '').trim() || email.split('@')[0];
    if (password.length < 6) { setMessage('Parol kamida 6 belgidan iborat bo‘lsin.'); return; }
    saveDemoAccount({ name, email });
    router.push('/wallet');
  }
  return <main className="shell"><header className="topbar"><Link className="brand" href="/">SCOOTER RENT</Link><Link href="/" className="btn btn-light">Bosh sahifa</Link></header><section className="auth-card"><div className="eyebrow">DEMO HISOB</div><h2>{mode === 'login' ? 'Tizimga kiring' : 'Hisob yarating'}</h2><p style={{color:'#75796f',lineHeight:1.5}}>Akkaunt ma’lumotlari faqat ushbu brauzerda saqlanadi.</p><form onSubmit={submit}>{mode === 'register' && <><label>Ism familiya</label><input name="name" required minLength={2} placeholder="Ismingiz"/> </>}<label>Email manzil</label><input name="email" type="email" required placeholder="siz@email.uz"/><label>Parol</label><input name="password" type="password" required minLength={6} placeholder="Kamida 6 belgi"/><button className="btn" style={{width:'100%'}}>{mode === 'login' ? 'Kirish' : 'Ro‘yxatdan o‘tish'}</button></form>{message && <div className="notice">{message}</div>}<p style={{fontSize:14,color:'#777',marginTop:22}}>{mode === 'login' ? 'Akkauntingiz yo‘qmi?' : 'Akkauntingiz bormi?'} <button onClick={()=>{setMode(mode === 'login' ? 'register' : 'login');setMessage('')}} style={{border:0,background:'none',color:'#47720d',fontWeight:700,cursor:'pointer'}}>{mode === 'login' ? 'Ro‘yxatdan o‘ting' : 'Kirish'}</button></p><div className="notice">Demo login. Haqiqiy autentifikatsiya va akkauntlarni serverda saqlash ulanmagan.</div></section></main>;
}
