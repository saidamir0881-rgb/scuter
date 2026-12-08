import { describe, it, expect } from 'vitest';
import { affordableMinutes, canPayNextMinute, elapsedFullMinutes, minimumStartBalance } from './billing';

describe('ijara hisob-kitobi', () => {
  it('boshlash uchun ochish va kamida bir daqiqa haqini talab qiladi', () => {
    expect(minimumStartBalance(1990, 1000)).toBe(2990);
  });

  it('faqat to‘liq o‘tgan daqiqalarni hisoblaydi', () => {
    expect(elapsedFullMinutes(0, 59_999)).toBe(0);
    expect(elapsedFullMinutes(0, 60_000)).toBe(1);
    expect(elapsedFullMinutes(60_000, 30_000)).toBe(0);
  });

  it('balansdan ortiq pul yechmasdan to‘lanadigan to‘liq daqiqalarni qaytaradi', () => {
    expect(affordableMinutes(3000, 10, 1000)).toBe(3);
    expect(affordableMinutes(999, 1, 1000)).toBe(0);
    expect(affordableMinutes(0, 1, 1000)).toBe(0);
  });

  it('keyingi daqiqaga mablag‘ yetmasa avtomatik tugatishni belgilaydi', () => {
    expect(canPayNextMinute(1000, 1000)).toBe(true);
    expect(canPayNextMinute(999, 1000)).toBe(false);
  });
});
