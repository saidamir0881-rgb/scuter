import { clearAuthToken } from './api';

export type DemoAccount = { id: string; name: string; email: string; balance: number; role: 'user' | 'admin' };
const ACCOUNT_KEY = 'scooter-demo-account';

export function getDemoAccount(): DemoAccount | null {
  if (typeof window === 'undefined' || !window.localStorage.getItem('scooter-auth-token')) return null;
  try { return JSON.parse(window.localStorage.getItem(ACCOUNT_KEY) || 'null') as DemoAccount | null; }
  catch { window.localStorage.removeItem(ACCOUNT_KEY); return null; }
}

export function saveDemoAccount(account: DemoAccount) {
  window.localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
}

export function clearDemoAccount() {
  window.localStorage.removeItem(ACCOUNT_KEY);
  clearAuthToken();
}
