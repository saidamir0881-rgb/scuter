'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { saveDemoAccount } from '../../lib/demo-account';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [message, setMessage] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const password = String(form.get('password'));
    const name = String(form.get('name') || '').trim() || email.split('@')[0];
    if (password.length < 6) { setMessage('Parol kamida 6 belgidan iborat bo‘lsin.'); return; }
    if (supabase) {
      const result = mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
      if (result.error) { setMessage(result.error.message); return; }
      const user = result.data.user;
      if (!result.data.session || !user) {
        setMessage('Hisob yaratildi. Emailingizni tasdiqlang, so‘ng tizimga kiring.');
        setMode('login');
        return;
      }
      saveDemoAccount({ name: String(user.user_metadata?.full_name || name), email: user.email || email });
      router.push('/wallet');
      return;
    }
    saveDemoAccount({ name, email });
    router.push('/wallet');
  }
  return <main className="shell"><header className="topbar"><Link className="brand" href="/">SCOOTER RENT</Link><Link href="/" className="btn btn-light">Bosh sahifa</Link></header><section className="auth-card"><div className="eyebrow">{supabase ? 'SUPABASE HISOBI' : 'DEMO HISOB'}</div><h2>{mode === 'login' ? 'Tizimga kiring' : 'Hisob yarating'}</h2><p style={{color:'#75796f',lineHeight:1.5}}>{supabase ? 'Akkaunt Supabase Auth’da yaratiladi.' : 'Akkaunt ma’lumotlari serverga yozilmaydi; demo sessiya brauzerda vaqtincha saqlanadi.'}</p><form onSubmit={submit}>{mode === 'register' && <><label>Ism familiya</label><input name="name" required minLength={2} placeholder="Ismingiz"/> </>}<label>Email manzil</label><input name="email" type="email" required placeholder="siz@email.uz"/><label>Parol</label><input name="password" type="password" required minLength={6} placeholder="Kamida 6 belgi"/><button className="btn" style={{width:'100%'}}>{mode === 'login' ? 'Kirish' : 'Ro‘yxatdan o‘tish'}</button></form>{message && <div className="notice">{message}</div>}<p style={{fontSize:14,color:'#777',marginTop:22}}>{mode === 'login' ? 'Akkauntingiz yo‘qmi?' : 'Akkauntingiz bormi?'} <button onClick={()=>{setMode(mode === 'login' ? 'register' : 'login');setMessage('')}} style={{border:0,background:'none',color:'#47720d',fontWeight:700,cursor:'pointer'}}>{mode === 'login' ? 'Ro‘yxatdan o‘ting' : 'Kirish'}</button></p></section></main>;
}
