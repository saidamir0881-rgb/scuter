'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LocateFixed } from 'lucide-react';
import { apiFetch, saveAuthToken } from '../lib/api';
import { DemoAccount, saveDemoAccount } from '../lib/demo-account';

export default function AuthScreen({ initialMode = 'login' }: { initialMode?: 'login' | 'register' }) {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '').trim().toLowerCase();
    const password = String(form.get('password') || '');
    const name = String(form.get('name') || '').trim() || email.split('@')[0];
    if (password.length < 8) {
      setMessage('Parol kamida 8 belgidan iborat bo‘lsin.');
      return;
    }

    try {
      const result = await apiFetch<{ data: { user: DemoAccount; token: string } }>(`/auth/${mode}`, {
        method: 'POST', body: JSON.stringify(mode === 'register' ? { name, email, password } : { email, password }),
      });
      saveAuthToken(result.data.token);
      saveDemoAccount(result.data.user);
      const requestedNext = new URLSearchParams(window.location.search).get('next');
      const nextPath = requestedNext?.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : '';
      router.push(result.data.user.role === 'admin' ? '/admin' : nextPath || '/map');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Hisobga kirishda xatolik yuz berdi.');
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card app-auth-card">
        <div className="auth-brand"><span className="app-brand-mark"><LocateFixed size={19}/></span><span>SCOOTER</span></div>
        <div className="eyebrow">TOSHKENTDA SAMOKAT IJARASI</div>
        <h1>{mode === 'register' ? 'Ro‘yxatdan o‘ting' : 'Tizimga kiring'}</h1>
        <p className="auth-copy">Yaqin samokatlarni xaritada ko‘rish uchun hisobingizga kiring.</p>
        <form onSubmit={submit}>
          {mode === 'register' && <label>Ism familiya<input name="name" autoComplete="name" required minLength={2} placeholder="Ismingiz"/></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required placeholder="siz@email.uz"/></label>
          <label>Parol<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={8} placeholder="Kamida 8 belgi"/></label>
          {message && <div className="notice" role="alert">{message}</div>}
          <button className="btn app-auth-submit">{mode === 'register' ? 'Ro‘yxatdan o‘tish' : 'Kirish'}</button>
        </form>
        <p className="auth-switch">
          {mode === 'register' ? 'Akkauntingiz bormi?' : 'Yangi foydalanuvchimisiz?'}{' '}
          <button type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setMessage(''); }}>
            {mode === 'register' ? 'Kirish' : 'Ro‘yxatdan o‘tish'}
          </button>
        </p>
        <p className="auth-integration-note">Demo hisobingiz va balansingiz serverdagi ma’lumotlar bazasida saqlanadi.</p>
      </section>
    </main>
  );
}
