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
const scooters: Scooter[] = [];
const pricing = { unlock_fee: 1900, price_per_minute: 1000, minimum_wallet_balance: 5000, free_minutes: 0 };
const rentals = new Map<string, { id: string; scooter_id: string; status: string; start_time: string }>();
const zones = [
  { id: 'ride-area', name: 'Yurish mumkin bo‘lgan hudud', description: 'Foydalanuvchi yuborgan xarita rasmi asosida taxminiy sozlama', type: 'RIDE_AREA', speed_limit: null, is_active: true, center: [69.267, 41.31], radius_meters: 3800 },
  { id: 'outside-ride-area', name: 'Qizil zona — yurish taqiqlanadi', description: 'Ruxsat etilgan doiradan tashqaridagi hudud', type: 'NO_RIDE', speed_limit: 0, is_active: true, center: [69.267, 41.31], radius_meters: 3800 },
  { id: 'outer-boundary', name: 'Hudud chegarasi', description: 'Kengaytirilgan tashqi chegara', type: 'BOUNDARY', speed_limit: null, is_active: true, center: [69.267, 41.31], radius_meters: 6000 },
];

const docs = {
  openapi: '3.0.0', info: { title: 'Scooter Rent API', version: '1.0.0', description: 'Demo rejimdagi Scooter Rent API' },
  servers: [{ url: 'http://localhost:5000/api' }],
  paths: Object.fromEntries(['/health', '/scooters', '/scooters/{id}', '/pricing', '/zones', '/admin/dashboard', '/rentals/start', '/rentals/end', '/payments/topup'].map(path => [path, { get: { summary: path, responses: { '200': { description: 'OK' } } }, post: { summary: path, responses: { '200': { description: 'OK' } } } }])),
};

app.get('/api/health', (_req, res) => res.json({ ok: true, mode: 'waiting_for_yoto', service: 'scooter-rent-api' }));
app.get('/api/scooters', (_req, res) => res.status(503).json({ data: [], source: 'yoto_unconfigured', error: { message: 'YOTO operator API ulanmagan' } }));
app.get('/api/scooters/:id', (req, res) => {
  const scooter = scooters.find(item => item.id === req.params.id || item.qr_code === req.params.id || item.scooter_code === req.params.id);
  if (!scooter) return res.status(404).json({ error: { message: 'Samokat topilmadi' } });
  return res.json({ data: scooter, source: 'yoto' });
});
app.get('/api/pricing', (_req, res) => res.json({ data: pricing }));
app.get('/api/zones', (_req, res) => res.json({ data: zones }));
app.get('/api/admin/dashboard', (_req, res) => res.json({ data: { scooters: 0, available: 0, rented: 0, users: 0, activeRentals: [...rentals.values()].filter(r => r.status === 'active').length, revenue: 0 } }));

app.post('/api/rentals/start', (req, res) => {
  const parsed = z.object({ scooter_id: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Samokat identifikatori kerak' } });
  const scooter = scooters.find(item => item.id === parsed.data.scooter_id || item.qr_code === parsed.data.scooter_id || item.scooter_code === parsed.data.scooter_id);
  if (!scooter) return res.status(404).json({ error: { message: 'Samokat topilmadi' } });
  if (scooter.status !== 'available') return res.status(409).json({ error: { message: 'Samokat hozir ijaraga mavjud emas' } });
  const rental = { id: `demo-rental-${Date.now()}`, scooter_id: scooter.id, status: 'active', start_time: new Date().toISOString() };
  rentals.set(rental.id, rental);
  scooter.status = 'rented';
  return res.status(201).json({ data: { ...rental, price_per_minute: pricing.price_per_minute, source: 'yoto' }, message: 'Ijara YOTO qurilmasiga yuborildi.' });
});
app.post('/api/rentals/end', (req, res) => {
  const parsed = z.object({ rental_id: z.string().min(1), duration_minutes: z.number().int().min(1).max(1440).default(1) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Ijara ma’lumotlari noto‘g‘ri' } });
  const rental = rentals.get(parsed.data.rental_id);
  if (!rental || rental.status !== 'active') return res.status(404).json({ error: { message: 'Faol ijara topilmadi' } });
  rental.status = 'completed';
  const scooter = scooters.find(item => item.id === rental.scooter_id);
  if (scooter) scooter.status = 'available';
  const minutes = parsed.data.duration_minutes;
  return res.json({ data: { id: rental.id, status: 'completed', duration: minutes, total_price: pricing.unlock_fee + minutes * pricing.price_per_minute, currency: 'UZS', source: 'yoto' }, message: 'Ijara yakunlandi.' });
});
app.post('/api/payments/topup', (req, res) => {
  const parsed = z.object({ amount: z.number().int().min(10000).max(2_000_000), outcome: z.enum(['success', 'failure']).default('success') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: { message: 'Miqdor 10 000 dan 2 000 000 so‘mgacha bo‘lishi kerak' } });
  return res.status(503).json({ error: { message: 'To‘lov provayderi ulanmagan' } });
});
app.get('/api-docs.json', (_req, res) => res.json(docs));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(docs, { customSiteTitle: 'Scooter Rent API hujjatlari' }));
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { console.error(err); res.status(500).json({ error: { message: 'Serverda kutilmagan xatolik yuz berdi' } }); });

export const server = createServer(app);
export const io = new Server(server, { cors: { origin: process.env.FRONTEND_URL || 'http://localhost:3000' } });
io.on('connection', socket => socket.emit('scooter:status', { message: 'Demo telemetriya kanaliga ulandingiz' }));
if (process.env.NODE_ENV !== 'test') server.listen(Number(process.env.PORT) || 5000, () => console.log('API http://localhost:5000/api | Swagger /api-docs'));
