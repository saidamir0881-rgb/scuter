export type DemoAccount = { name: string; email: string; balance: number };

const ACCOUNT_KEY = 'scooter-demo-account';
const BALANCE_KEY = 'scooter-demo-balance';

export function getDemoAccount(): DemoAccount | null {
  if (typeof window === 'undefined') return null;
  const raw = window.sessionStorage.getItem(ACCOUNT_KEY);
  if (!raw) return null;
  try {
    const account = JSON.parse(raw) as Omit<DemoAccount, 'balance'>;
    return { ...account, balance: Number(window.sessionStorage.getItem(BALANCE_KEY) || 0) };
  } catch {
    window.sessionStorage.removeItem(ACCOUNT_KEY);
    return null;
  }
}

export function saveDemoAccount(account: Omit<DemoAccount, 'balance'>) {
  window.sessionStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  if (window.sessionStorage.getItem(BALANCE_KEY) === null) window.sessionStorage.setItem(BALANCE_KEY, '0');
}

export function addDemoBalance(amount: number) {
  const balance = Number(window.sessionStorage.getItem(BALANCE_KEY) || 0) + amount;
  window.sessionStorage.setItem(BALANCE_KEY, String(balance));
  return balance;
}

export function clearDemoAccount() {
  window.sessionStorage.removeItem(ACCOUNT_KEY);
  window.sessionStorage.removeItem(BALANCE_KEY);
}
