import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './index';

describe('scooter API', () => {
  it('database ulanmaganida API xotiradagi vaqtinchalik ma’lumotni bermaydi', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(503);
    expect(response.body.error.message).toContain('DATABASE_URL');
  });

  it('ma’lumotlar bazasisiz namuna samokatlarni haqiqiy inventar sifatida ko‘rsatmaydi', async () => {
    const response = await request(app).get('/api/scooters');
    expect(response.status).toBe(503);
    expect(response.body.data).toBeUndefined();
  });

  it('demo mablag‘ni haqiqiy to‘lov muvaffaqiyati sifatida qaytarmaydi', async () => {
    const response = await request(app).post('/api/payments/topup').send({ amount: 50_000 });
    expect(response.status).toBe(403);
    expect(response.body.error.message).toContain('demo/topup');
  });

  it('demo kreditni baza ulanmaguncha hisobga qo‘shdim deb ko‘rsatmaydi', async () => {
    const response = await request(app).post('/api/demo/topup').send({ amount: 50_000, idempotency_key: '1ae9a483-8fda-4c42-a84f-e8ad5ed4f976' });
    expect(response.status).toBe(503);
    expect(response.body.error.message).toContain('DATABASE_URL');
  });

  it('hududlar xarita uchun ochiq bo‘ladi', async () => {
    const response = await request(app).get('/api/zones');
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
  });
});
