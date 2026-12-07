import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { Server } from 'socket.io';
import swaggerUi from 'swagger-ui-express';
import { z } from 'zod';

export const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:3000' }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

type Scooter = { id: string; scooter_code: string; model: string; battery: number; latitude: number; longitude: number; status: string; qr_code: string };
const scooters: Scooter[] = Array.from({ length: 15 }, (_, i) => ({ id: `demo-${i + 1}`, scooter_code: `SR-${String(i + 1).padStart(3, '0')}`, model: i % 2 ? 'Ninebot Max G2' : 'Xiaomi 4 Pro', battery: 54 + (i * 7) % 46, latitude: 41.2995 + Math.sin(i * 2.4) * 0.025, longitude: 69.2401 + Math.cos(i * 1.7) * 0.03, status: i === 10 ? 'maintenance' : i === 13 ? 'offline' : i === 7 ? 'rented' : 'available', qr_code: `SCOOTER-${String(i + 1).padStart(3, '0')}` }));
const pricing = { unlock_fee: 2000, price_per_minute: 500, hourly_price: 18000, minimum_wallet_balance: 5000, free_minutes: 0 };
const rentals = new Map<string, { id: string; scooter_id: string; status: string; start_time: string }>();
const zones = [
  { id: 'demo-red', name: 'Namuna: piyodalar hududi', description: 'Faqat ko‘rsatma uchun, rasmiy hudud emas', type: 'NO_RIDE', speed_limit: 0, is_active: true, coordinates: [[41.305, 69.27], [41.31, 69.27], [41.31, 69.28], [41.305, 69.28]] },
  { id: 'demo-slow', name: 'Namuna: sekin harakat hududi', description: 'Namuna hudud, rasmiy cheklov emas', type: 'SLOW_SPEED', speed_limit: 10, is_active: true, coordinates: [[41.285, 69.23], [41.29, 69.23], [41.29, 69.24], [41.285, 69.24]] },
];

const docs = {
  openapi: '3.0.0', info: { title: 'Scooter Rent API', version: '1.0.0', description: 'Demo rejimdagi Scooter Rent API' },
  servers: [{ url: 'http://localhost:5000/api' }],
  paths: Object.fromEntries(['/health', '/scooters', '/scooters/{id}', '/pricing', '/zones', '/admin/dashboard', '/rentals/start', '/rentals/end', '/payments/topup'].map(path => [path, { get: { summary: path, responses: { '200': { description: 'OK' } } }, post: { summary: path, responses: { '200': { description: 'OK' } } } }])),
};

app.get('/api/health', (_req, res) => res.json({ ok: true, mode: 'demo', service: 'scooter-rent-api' }));
app.get('/api/scooters', (_req, res) => res.json({ data: scooters, source: 'demo' }));
app.get('/api/scooters/:id', (req, res) => {
  const scooter = scooters.find(item => item.id === req.params.id || item.qr_code === req.params.id || item.scooter_code === req.params.id);
  if (!scooter) return res.status(404).json({ error: { message: 'Samokat topilmadi' } });
  return res.json({ data: scooter, source: 'demo' });
});
app.get('/api/pricing', (_req, res) => res.json({ data: pricing, source: 'demo' }));
app.get('/api/zones', (_req, res) => res.json({ data: zones, source: 'demo' }));
app.get('/api/admin/dashboard', (_req, res) => res.json({ source: 'demo', data: { scooters: scooters.length, available: scooters.filter(s => s.status === 'available').length, rented: scooters.filter(s => s.status === 'rented').length, users: 10, activeRentals: [...rentals.values()].filter(r => r.status === 'active').length, revenue: 248000 } }));

app.post('/api/rentals/start', (req, res) => {
  const parsed = z.object({ scooter_id: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Samokat identifikatori kerak' } });
  const scooter = scooters.find(item => item.id === parsed.data.scooter_id || item.qr_code === parsed.data.scooter_id || item.scooter_code === parsed.data.scooter_id);
  if (!scooter) return res.status(404).json({ error: { message: 'Samokat topilmadi' } });
  if (scooter.status !== 'available') return res.status(409).json({ error: { message: 'Samokat hozir ijaraga mavjud emas' } });
  const rental = { id: `demo-rental-${Date.now()}`, scooter_id: scooter.id, status: 'active', start_time: new Date().toISOString() };
  rentals.set(rental.id, rental);
  scooter.status = 'rented';
  return res.status(201).json({ data: { ...rental, price_per_minute: pricing.price_per_minute, source: 'demo' }, message: 'Demo ijara boshlandi. Qulflash ochilishi simulyatsiya qilindi.' });
});
app.post('/api/rentals/end', (req, res) => {
  const parsed = z.object({ rental_id: z.string().min(1), duration_minutes: z.number().int().min(1).max(1440).default(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Ijara ma’lumotlari noto‘g‘ri' } });
  const rental = rentals.get(parsed.data.rental_id);
  if (!rental || rental.status !== 'active') return res.status(404).json({ error: { message: 'Faol demo ijara topilmadi' } });
  rental.status = 'completed';
  const scooter = scooters.find(item => item.id === rental.scooter_id);
  if (scooter) scooter.status = 'available';
  const minutes = parsed.data.duration_minutes;
  return res.json({ data: { id: rental.id, status: 'completed', duration: minutes, total_price: pricing.unlock_fee + minutes * pricing.price_per_minute, currency: 'UZS', source: 'demo' }, message: 'Ijara yakunlandi. To‘lov demo rejimda hisoblandi.' });
});
app.post('/api/payments/topup', (req, res) => {
  const parsed = z.object({ amount: z.number().int().min(10000).max(2_000_000), outcome: z.enum(['success', 'failure']).default('success') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Miqdor 10 000 dan 2 000 000 so‘mgacha bo‘lishi kerak' } });
  return res.json({ data: { reference: `DEMO-${Date.now()}`, amount: parsed.data.amount, status: parsed.data.outcome === 'success' ? 'completed' : 'failed', message: 'Bu demo to‘lov simulyatsiyasi. Haqiqiy pul yechilmadi.' } });
});
app.get('/api-docs.json', (_req, res) => res.json(docs));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(docs, { customSiteTitle: 'Scooter Rent API hujjatlari' }));
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { console.error(err); res.status(500).json({ error: { message: 'Serverda kutilmagan xatolik yuz berdi' } }); });

export const server = createServer(app);
export const io = new Server(server, { cors: { origin: process.env.FRONTEND_URL || 'http://localhost:3000' } });
io.on('connection', socket => socket.emit('scooter:status', { message: 'Demo telemetriya kanaliga ulandingiz' }));
if (process.env.NODE_ENV !== 'test') server.listen(Number(process.env.PORT) || 5000, () => console.log('API http://localhost:5000/api | Swagger /api-docs'));
