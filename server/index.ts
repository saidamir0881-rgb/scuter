import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'crypto';
import { promisify } from 'util';
import { Pool, PoolClient } from 'pg';
import { affordableMinutes, canPayNextMinute, elapsedFullMinutes, minimumStartBalance } from './billing';
import { Server } from 'socket.io';
import swaggerUi from 'swagger-ui-express';
import { z } from 'zod';

export const app = express();
const apiOrigin = process.env.FRONTEND_URL || 'http://localhost:3000';
if (process.env.VERCEL) app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: apiOrigin }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const databaseSsl = process.env.DATABASE_SSL === 'disable'
  ? false
  : process.env.DATABASE_SSL_CA
    ? { ca: process.env.DATABASE_SSL_CA }
    : process.env.DATABASE_SSL
      ? {}
      : undefined;
const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: databaseSsl, max: Number(process.env.DB_POOL_SIZE || (process.env.VERCEL ? 1 : 5)) }) : null;
const scrypt = promisify(scryptCallback);
const demoCenter = { latitude: 41.31, longitude: 69.267 };
let dbReady: Promise<void> | null = null;
const zones = [
  { id: 'ride-area', name: 'Yurish mumkin bo‘lgan doira', description: 'Yagona oq hudud ichida yurish mumkin', type: 'RIDE_AREA', speed_limit: null, is_active: true, center: [69.267, 41.31], radius_meters: 6000 },
  { id: 'outside-ride-area', name: 'Doiradan tashqari — yurish taqiqlanadi', description: 'Doiradan tashqaridagi qizil hudud', type: 'NO_RIDE', speed_limit: 0, is_active: true, center: [69.267, 41.31], radius_meters: 6000 },
];

const docs = { openapi: '3.0.0', info: { title: 'Scooter Rent API', version: '2.0.0', description: 'Demo ijara va boshqaruv API' }, servers: [{ url: 'http://localhost:5000/api' }] };
function db() { if (!pool) throw new Error('Ma’lumotlar bazasi ulanmagan. DATABASE_URL sozlang.'); return pool; }
async function ready() {
  if (!pool) throw new Error('Ma’lumotlar bazasi ulanmagan. DATABASE_URL sozlang.');
  if (!dbReady) dbReady = (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS users (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS scooters (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), scooter_code TEXT NOT NULL UNIQUE, model TEXT NOT NULL, battery INTEGER NOT NULL DEFAULT 100 CHECK (battery BETWEEN 0 AND 100), latitude DOUBLE PRECISION NOT NULL, longitude DOUBLE PRECISION NOT NULL, status TEXT NOT NULL DEFAULT 'available', qr_code TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rentals (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id), scooter_id UUID NOT NULL REFERENCES scooters(id), status TEXT NOT NULL DEFAULT 'active', start_time TIMESTAMPTZ NOT NULL DEFAULT now(), end_time TIMESTAMPTZ, unlock_fee BIGINT NOT NULL, price_per_minute BIGINT NOT NULL, tariff TEXT NOT NULL DEFAULT 'minute', hourly_price BIGINT NOT NULL DEFAULT 45000, billed_minutes INTEGER NOT NULL DEFAULT 0, total_price BIGINT NOT NULL DEFAULT 0, ended_reason TEXT, route_points JSONB NOT NULL DEFAULT '[]'::jsonb);
      ALTER TABLE rentals ADD COLUMN IF NOT EXISTS tariff TEXT NOT NULL DEFAULT 'minute';
      ALTER TABLE rentals ADD COLUMN IF NOT EXISTS hourly_price BIGINT NOT NULL DEFAULT 45000;
      ALTER TABLE rentals ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ;
      ALTER TABLE rentals ADD COLUMN IF NOT EXISTS paused_ms BIGINT NOT NULL DEFAULT 0;
      ALTER TABLE rentals ADD COLUMN IF NOT EXISTS battery_drain_intervals INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE rentals ADD COLUMN IF NOT EXISTS route_points JSONB NOT NULL DEFAULT '[]'::jsonb;
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_rental_per_scooter ON rentals(scooter_id) WHERE status = 'active';
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_rental_per_user ON rentals(user_id) WHERE status = 'active';
      CREATE TABLE IF NOT EXISTS transactions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id), rental_id UUID REFERENCES rentals(id), type TEXT NOT NULL, amount BIGINT NOT NULL, balance_after BIGINT NOT NULL CHECK (balance_after >= 0), idempotency_key TEXT NOT NULL UNIQUE, description TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      INSERT INTO settings(key,value) VALUES ('unlock_fee','1990'),('price_per_minute','1000'),('hourly_price','45000'),('demo_mode','true') ON CONFLICT (key) DO NOTHING;
      CREATE INDEX IF NOT EXISTS rentals_user_time ON rentals(user_id, start_time DESC);
      CREATE INDEX IF NOT EXISTS transactions_user_time ON transactions(user_id, created_at DESC);`);
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (adminEmail && adminPassword) {
      const found = await pool.query('SELECT id FROM users WHERE email=$1', [adminEmail]);
      if (!found.rowCount) await pool.query('INSERT INTO users(name,email,password_hash,role) VALUES ($1,$2,$3,\'admin\')', ['Administrator', adminEmail, await hashPassword(adminPassword)]);
      else await pool.query("UPDATE users SET role='admin' WHERE email=$1", [adminEmail]);
    }
    const count = Number((await pool.query('SELECT count(*)::int AS n FROM scooters')).rows[0].n);
    if (!count && (await getSetting('demo_mode')) === 'true') {
      const client = await pool.connect();
      try { await client.query('BEGIN');
        for (let index=0; index<48; index++) {
          const angle=index*Math.PI*(3-Math.sqrt(5)); const radius=220+4100*Math.sqrt((index+.5)/48);
          const lat=demoCenter.latitude+(radius/111320)*Math.sin(angle); const lon=demoCenter.longitude+(radius/(111320*Math.cos(demoCenter.latitude*Math.PI/180)))*Math.cos(angle); const code=`SC-${String(index+1).padStart(3,'0')}`;
          const appUrl=(process.env.PUBLIC_APP_URL||'http://localhost:3000').replace(/\/$/,'');
          await client.query('INSERT INTO scooters(scooter_code,model,battery,latitude,longitude,qr_code) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(scooter_code) DO NOTHING',[code,'Elektr samokat',55+(index*17)%45,lat,lon,`${appUrl}/map?scooter=${encodeURIComponent(code)}`]);
        }
        await client.query('COMMIT');
      } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    }
  })();
  return dbReady;
}
async function getSetting(key: string, client: Pool | PoolClient = db()): Promise<string> { const result = await client.query('SELECT value FROM settings WHERE key=$1',[key]); return result.rows[0]?.value ?? ''; }
async function getPricing(client: Pool | PoolClient = db()) { return { unlock_fee: Number(await getSetting('unlock_fee',client)), price_per_minute: Number(await getSetting('price_per_minute',client)), hourly_price: Number(await getSetting('hourly_price',client)), demo_mode: (await getSetting('demo_mode',client)) === 'true' }; }
async function hashPassword(password: string) { const salt = randomBytes(16).toString('hex'); const derived = await scrypt(password,salt,64) as Buffer; return `${salt}:${derived.toString('hex')}`; }
async function verifyPassword(password: string, stored: string) { const [salt,hex] = stored.split(':'); if (!salt || !hex) return false; const actual=await scrypt(password,salt,64) as Buffer; const expected=Buffer.from(hex,'hex'); return actual.length===expected.length && timingSafeEqual(actual,expected); }
function tokenHash(token: string) { return createHash('sha256').update(token).digest('hex'); }
async function currentUser(req: express.Request, lock = false, client: Pool | PoolClient = db()) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i,''); if (!token) return null;
  const result = await client.query(`SELECT u.id,u.name,u.email,u.role,u.balance FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()${lock ? ' FOR UPDATE OF u' : ''}`,[tokenHash(token)]);
  return result.rows[0] || null;
}
function asyncRoute(fn: (req: express.Request,res: express.Response)=>Promise<unknown>) { return (req: express.Request,res: express.Response,next: express.NextFunction) => { void fn(req,res).catch(next); }; }
async function requireUser(req: express.Request,res: express.Response,admin=false, client: Pool | PoolClient = db()) {
  const user=await currentUser(req,false,client); if(!user){ res.status(401).json({error:{message:'Hisobga qayta kiring.'}}); return null; }
  if(admin && user.role!=='admin'){ res.status(403).json({error:{message:'Bu amal faqat administrator uchun.'}}); return null; }
  return user;
}
async function transaction<T>(work: (client: PoolClient)=>Promise<T>): Promise<T> { const client=await db().connect(); try { await client.query('BEGIN'); const out=await work(client); await client.query('COMMIT'); return out; } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); } }
type RentalRow = { id:string; user_id:string; scooter_id:string; status:string; tariff?:string; hourly_price?:string; start_time:Date; end_time:Date|null; paused_at?:Date|null; paused_ms?:string|number; battery_drain_intervals?:number|string; unlock_fee:string; price_per_minute:string; billed_minutes:number; total_price:string; scooter_code:string; name?:string; route_points?:Array<{latitude:number;longitude:number}> };
async function applyBatteryDrain(client: PoolClient, rental: RentalRow, activeMinutes: number) {
  const previous = Number(rental.battery_drain_intervals || 0);
  const intervals = Math.max(previous, Math.floor(Math.max(0, activeMinutes) / 10));
  const drain = Math.max(0, intervals - previous);
  if (drain) await client.query('UPDATE scooters SET battery=GREATEST(0,battery-$1) WHERE id=$2', [drain, rental.scooter_id]);
  if (intervals !== previous) await client.query('UPDATE rentals SET battery_drain_intervals=$1 WHERE id=$2', [intervals, rental.id]);
  rental.battery_drain_intervals = intervals;
}
async function finishRental(client: PoolClient, rental: RentalRow, reason: string, requestedMinutes?: number) {
  const user=(await client.query('SELECT balance FROM users WHERE id=$1 FOR UPDATE',[rental.user_id])).rows[0];
  const activeStart=rental.start_time.getTime()+Number(rental.paused_ms||0);
  const activeEnd=rental.paused_at ? new Date(rental.paused_at).getTime() : Date.now();
  const actualElapsed=elapsedFullMinutes(activeStart,activeEnd);
  const elapsed=elapsedFullMinutes(activeStart,requestedMinutes === undefined ? activeEnd : activeStart+requestedMinutes*60_000);
  await applyBatteryDrain(client, rental, actualElapsed);
  if(rental.tariff==='hour'){
    const duration=Math.min(60,elapsed);const total=Number(rental.total_price);const balance=Number(user.balance);
    await client.query("UPDATE rentals SET status='completed',end_time=now(),billed_minutes=$1,ended_reason=$2 WHERE id=$3 AND status='active'",[duration,reason,rental.id]);
    await client.query("UPDATE scooters SET status='available' WHERE id=$1 AND status='rented'",[rental.scooter_id]);
    return {id:rental.id,status:'completed',scooter_code:rental.scooter_code,start_time:rental.start_time,end_time:new Date(),duration_minutes:duration,unlock_fee:Number(rental.unlock_fee),rental_price:total-Number(rental.unlock_fee),total_price:total,balance,ended_reason:reason,tariff:'hour',route_points:rental.route_points||[]};
  }
  const due=Math.max(0,elapsed-rental.billed_minutes); const rate=Number(rental.price_per_minute); let balance=Number(user.balance); let charged=0;
  const payable=affordableMinutes(balance,due,rate);
  for(let i=0;i<payable;i++) { balance-=rate; charged++; const minute=Number(rental.billed_minutes)+i+1;
    await client.query('UPDATE users SET balance=$1 WHERE id=$2',[balance,rental.user_id]);
    await client.query('INSERT INTO transactions(user_id,rental_id,type,amount,balance_after,idempotency_key,description) VALUES($1,$2,\'rental_minute\',$3,$4,$5,$6) ON CONFLICT(idempotency_key) DO NOTHING',[rental.user_id,rental.id,-rate,balance,`rental:${rental.id}:minute:${minute}`,`Samokat ijarasi · ${minute}-daqiqa`]);
  }
  const total=Number(rental.unlock_fee)+(Number(rental.billed_minutes)+charged)*rate;
  await client.query("UPDATE rentals SET status='completed',end_time=now(),billed_minutes=billed_minutes+$1,total_price=$2,ended_reason=$3 WHERE id=$4 AND status='active'",[charged,total,reason,rental.id]);
  await client.query("UPDATE scooters SET status='available' WHERE id=$1 AND status='rented'",[rental.scooter_id]);
  return { id:rental.id,status:'completed',scooter_code:rental.scooter_code,start_time:rental.start_time,end_time:new Date(),duration_minutes:Number(rental.billed_minutes)+charged,unlock_fee:Number(rental.unlock_fee),rental_price:(Number(rental.billed_minutes)+charged)*rate,total_price:total,balance,ended_reason:reason,route_points:rental.route_points||[] };
}
async function reconcileRental(id: string) {
  return transaction(async client => {
    const result=await client.query("SELECT r.*,s.scooter_code FROM rentals r JOIN scooters s ON s.id=r.scooter_id WHERE r.id=$1 AND r.status='active' FOR UPDATE OF r",[id]); if(!result.rowCount)return null;
    const rental=result.rows[0] as RentalRow;
    const activeEnd=rental.paused_at ? new Date(rental.paused_at).getTime() : Date.now();
    const elapsed=elapsedFullMinutes(rental.start_time.getTime()+Number(rental.paused_ms||0),activeEnd);
    await applyBatteryDrain(client,rental,elapsed);
    if(rental.paused_at)return rental;
    if(rental.tariff==='hour')return elapsed>=60?finishRental(client,rental,'hour_complete',60):rental;
    const due=Math.max(0,elapsed-Number(rental.billed_minutes)); if(!due)return rental;
    const user=(await client.query('SELECT balance FROM users WHERE id=$1 FOR UPDATE',[rental.user_id])).rows[0]; const rate=Number(rental.price_per_minute); let balance=Number(user.balance); const payable=affordableMinutes(balance,due,rate);
    for(let i=0;i<payable;i++){balance-=rate;const minute=Number(rental.billed_minutes)+i+1;await client.query('UPDATE users SET balance=$1 WHERE id=$2',[balance,rental.user_id]);await client.query('INSERT INTO transactions(user_id,rental_id,type,amount,balance_after,idempotency_key,description) VALUES($1,$2,\'rental_minute\',$3,$4,$5,$6) ON CONFLICT(idempotency_key) DO NOTHING',[rental.user_id,rental.id,-rate,balance,`rental:${rental.id}:minute:${minute}`,`Samokat ijarasi · ${minute}-daqiqa`]);}
    if(payable<due || !canPayNextMinute(balance,rate)) return await finishRental(client,{...rental,billed_minutes:Number(rental.billed_minutes)+payable,total_price:String(Number(rental.unlock_fee)+(Number(rental.billed_minutes)+payable)*rate)},'balance_exhausted',Number(rental.billed_minutes)+payable);
    await client.query('UPDATE rentals SET billed_minutes=billed_minutes+$1,total_price=$2 WHERE id=$3',[payable,Number(rental.total_price)+payable*rate,rental.id]); return {...rental,billed_minutes:Number(rental.billed_minutes)+payable,total_price:String(Number(rental.total_price)+payable*rate)};
  });
}

app.get('/api/health', asyncRoute(async (_req,res)=>{ await ready(); res.json({ok:true,mode:'demo',service:'scooter-rent-api',database:'connected'}); }));
app.post('/api/auth/register',asyncRoute(async(req,res)=>{ await ready();const parsed=z.object({name:z.string().trim().min(2).max(80),email:z.string().email().max(200),password:z.string().min(8).max(128)}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:{message:'Ism, email va kamida 8 belgili parolni kiriting.'}});const {name,password}=parsed.data;const email=parsed.data.email.trim().toLowerCase();const pass=await hashPassword(password);try{const u=(await db().query('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email,role,balance',[name,email,pass])).rows[0];const token=randomBytes(32).toString('base64url');await db().query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')",[tokenHash(token),u.id]);res.status(201).json({data:{user:u,token}});}catch(e){if((e as {code?:string}).code==='23505')return res.status(409).json({error:{message:'Bu email bilan hisob mavjud.'}});throw e;}}));
app.post('/api/auth/login',asyncRoute(async(req,res)=>{await ready();const parsed=z.object({email:z.string().email(),password:z.string().min(1)}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:{message:'Email yoki parol noto‘g‘ri.'}});const row=(await db().query('SELECT * FROM users WHERE email=$1',[parsed.data.email.trim().toLowerCase()])).rows[0];if(!row||!(await verifyPassword(parsed.data.password,row.password_hash)))return res.status(401).json({error:{message:'Email yoki parol noto‘g‘ri.'}});const token=randomBytes(32).toString('base64url');await db().query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')",[tokenHash(token),row.id]);res.json({data:{user:{id:row.id,name:row.name,email:row.email,role:row.role,balance:Number(row.balance)},token}});}));
app.post('/api/auth/logout',asyncRoute(async(req,res)=>{await ready();const token=req.header('authorization')?.replace(/^Bearer\s+/i,'');if(token)await db().query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(token)]);res.json({ok:true});}));
app.get('/api/me',asyncRoute(async(req,res)=>{await ready();const user=await requireUser(req,res);if(user)res.json({data:user});}));
app.get('/api/me/transactions',asyncRoute(async(req,res)=>{await ready();const user=await requireUser(req,res);if(!user)return;const rows=await db().query('SELECT id,type,amount,balance_after,description,created_at,rental_id FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 200',[user.id]);res.json({data:rows.rows});}));
app.get('/api/pricing',asyncRoute(async(_req,res)=>{await ready();res.json({data:await getPricing()});}));
app.get('/api/zones',(_req,res)=>res.json({data:zones}));
app.get('/api/scooters',asyncRoute(async(_req,res)=>{await ready();const pricing=await getPricing();const rows=await db().query("SELECT id,scooter_code,model,battery,latitude,longitude,status,qr_code FROM scooters ORDER BY scooter_code");res.json({data:rows.rows,source:pricing.demo_mode?'demo':'fleet',mode:pricing.demo_mode?'demo':'live'});}));
app.get('/api/scooters/:id',asyncRoute(async(req,res)=>{await ready();const r=await db().query('SELECT id,scooter_code,model,battery,latitude,longitude,status,qr_code FROM scooters WHERE id::text=$1 OR qr_code=$1 OR scooter_code=$1',[req.params.id]);if(!r.rowCount)return res.status(404).json({error:{message:'Samokat topilmadi.'}});res.json({data:r.rows[0]});}));
app.post('/api/rentals/start',asyncRoute(async(req,res)=>{
  await ready();const point=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).optional();const parsed=z.object({scooter_id:z.string().min(1),tariff:z.enum(['minute','hour']).default('minute'),start_position:point}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:{message:'Samokat va tarifni tanlang.'}});
  const user=await requireUser(req,res);if(!user)return;
  const out=await transaction(async client=>{
    const u=(await client.query('SELECT id,balance FROM users WHERE id=$1 FOR UPDATE',[user.id])).rows[0];
    const s=(await client.query('SELECT * FROM scooters WHERE id::text=$1 OR qr_code=$1 OR scooter_code=$1 FOR UPDATE',[parsed.data.scooter_id])).rows[0];
    if(!s)return {status:404,error:'Samokat topilmadi.'};
    if(s.status!=='available')return {status:409,error:'Samokat hozir ijaraga mavjud emas.'};
    const active=await client.query("SELECT id FROM rentals WHERE user_id=$1 AND status='active'",[u.id]);
    if(active.rowCount)return {status:409,error:'Sizda allaqachon faol ijara bor.'};
    const prices=await getPricing(client);
    if(!prices.demo_mode)return {status:409,error:'Demo rejimi o‘chirilgan. Samokatni operator tizimi orqali ijaraga oling.'};
    const tariff=parsed.data.tariff;const minimum=prices.unlock_fee+(tariff==='hour'?prices.hourly_price:prices.price_per_minute);
    if(Number(u.balance)<minimum)return {status:402,error:`Tanlangan tarif uchun kamida ${minimum.toLocaleString('uz-UZ')} so‘m balans kerak.`};
    const advance=tariff==='hour'?prices.hourly_price:0;const balance=Number(u.balance)-prices.unlock_fee-advance;
    await client.query('UPDATE users SET balance=$1 WHERE id=$2',[balance,u.id]);
    const total=prices.unlock_fee+advance;
    const firstPoint=parsed.data.start_position||{latitude:Number(s.latitude),longitude:Number(s.longitude)};
    const inserted=await client.query("INSERT INTO rentals(user_id,scooter_id,unlock_fee,price_per_minute,tariff,hourly_price,total_price,route_points) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING *",[u.id,s.id,prices.unlock_fee,prices.price_per_minute,tariff,prices.hourly_price,total,JSON.stringify([firstPoint])]);
    const rental=inserted.rows[0];
    await client.query("INSERT INTO transactions(user_id,rental_id,type,amount,balance_after,idempotency_key,description) VALUES($1,$2,'unlock',$3,$4,$5,$6) ON CONFLICT(idempotency_key) DO NOTHING",[u.id,rental.id,-prices.unlock_fee,Number(u.balance)-prices.unlock_fee,`rental:${rental.id}:unlock`,`Samokatni ochish · ${s.scooter_code}`]);
    if(advance)await client.query("INSERT INTO transactions(user_id,rental_id,type,amount,balance_after,idempotency_key,description) VALUES($1,$2,'hourly_pass',$3,$4,$5,$6) ON CONFLICT(idempotency_key) DO NOTHING",[u.id,rental.id,-advance,balance,`rental:${rental.id}:hourly-pass`,`Soatlik tarif · ${s.scooter_code}`]);
    else if(balance!==Number(u.balance)-prices.unlock_fee)await client.query("UPDATE transactions SET balance_after=$1 WHERE idempotency_key=$2",[balance,`rental:${rental.id}:unlock`]);
    await client.query("UPDATE scooters SET status='rented' WHERE id=$1",[s.id]);
    return {status:201,data:{...rental,scooter_code:s.scooter_code,battery:Number(s.battery),balance:Number(balance),source:'demo'}};
  });
  if(out.status!==201)return res.status(out.status).json({error:{message:out.error}});
  res.status(201).json({data:out.data,message:'Demo samokat yoqildi. Ijara boshlandi.'});
}));
app.get('/api/rentals/current',asyncRoute(async(req,res)=>{
  await ready();const user=await requireUser(req,res);if(!user)return;
  const row=(await db().query("SELECT r.*,s.scooter_code,s.model,s.battery FROM rentals r JOIN scooters s ON s.id=r.scooter_id WHERE r.user_id=$1 AND r.status='active'",[user.id])).rows[0];
  if(!row){const completed=(await db().query("SELECT r.*,s.scooter_code,s.model,u.balance FROM rentals r JOIN scooters s ON s.id=r.scooter_id JOIN users u ON u.id=r.user_id WHERE r.user_id=$1 AND r.status='completed' AND r.end_time>now()-interval '10 minutes' ORDER BY r.end_time DESC LIMIT 1",[user.id])).rows[0];if(!completed)return res.json({data:null});return res.json({data:{...completed,balance:Number(completed.balance),total_price:Number(completed.total_price),unlock_fee:Number(completed.unlock_fee),price_per_minute:Number(completed.price_per_minute),auto_ended:true}});}
  const reconciled=await reconcileRental(row.id);const fresh=(await db().query('SELECT r.*,s.scooter_code,s.model,s.battery,u.balance FROM rentals r JOIN scooters s ON s.id=r.scooter_id JOIN users u ON u.id=r.user_id WHERE r.id=$1',[row.id])).rows[0];
  res.json({data:{...fresh,balance:Number(fresh.balance),total_price:Number(fresh.total_price),unlock_fee:Number(fresh.unlock_fee),price_per_minute:Number(fresh.price_per_minute),auto_ended:reconciled?.status==='completed'}});
}));
app.post('/api/rentals/end',asyncRoute(async(req,res)=>{await ready();const parsed=z.object({rental_id:z.string().uuid().optional()}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:{message:'Ijara ma’lumotlari noto‘g‘ri.'}});const user=await requireUser(req,res);if(!user)return;const id=parsed.data.rental_id||String((await db().query("SELECT id FROM rentals WHERE user_id=$1 AND status='active'",[user.id])).rows[0]?.id||'');if(!id)return res.status(404).json({error:{message:'Faol ijara topilmadi.'}});const result=await transaction(async client=>{const r=(await client.query("SELECT r.*,s.scooter_code FROM rentals r JOIN scooters s ON s.id=r.scooter_id WHERE r.id=$1 AND r.user_id=$2 AND r.status='active' FOR UPDATE OF r",[id,user.id])).rows[0] as RentalRow|undefined;if(!r)return null;return finishRental(client,r,'manual');});if(!result)return res.status(409).json({error:{message:'Ijara allaqachon yakunlangan.'}});res.json({data:result,message:'Ijara yakunlandi.'});}));
app.post('/api/rentals/pause',asyncRoute(async(req,res)=>{
  await ready();const parsed=z.object({rental_id:z.string().uuid(),action:z.enum(['pause','resume'])}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:{message:'Ijara boshqaruvi noto‘g‘ri.'}});
  const user=await requireUser(req,res);if(!user)return;
  if(parsed.data.action==='pause'){
    const active=(await db().query("SELECT id FROM rentals WHERE id=$1 AND user_id=$2 AND status='active'",[parsed.data.rental_id,user.id])).rows[0];
    if(!active)return res.status(404).json({error:{message:'Faol ijara topilmadi.'}});
    await reconcileRental(active.id);
  }
  const rental=await transaction(async client=>{
    const row=(await client.query("SELECT r.*,s.scooter_code FROM rentals r JOIN scooters s ON s.id=r.scooter_id WHERE r.id=$1 AND r.user_id=$2 AND r.status='active' FOR UPDATE OF r",[parsed.data.rental_id,user.id])).rows[0] as RentalRow|undefined;
    if(!row)return null;
    if(parsed.data.action==='pause'&&!row.paused_at) await client.query('UPDATE rentals SET paused_at=now() WHERE id=$1',[row.id]);
    if(parsed.data.action==='resume'&&row.paused_at) await client.query('UPDATE rentals SET paused_ms=paused_ms+floor(extract(epoch FROM (now()-paused_at))*1000)::bigint,paused_at=NULL WHERE id=$1',[row.id]);
    return (await client.query('SELECT r.*,s.scooter_code,s.battery,u.balance FROM rentals r JOIN scooters s ON s.id=r.scooter_id JOIN users u ON u.id=r.user_id WHERE r.id=$1',[row.id])).rows[0];
  });
  if(!rental)return res.status(404).json({error:{message:'Faol ijara topilmadi.'}});
  res.json({data:{...rental,balance:Number(rental.balance),total_price:Number(rental.total_price),unlock_fee:Number(rental.unlock_fee),price_per_minute:Number(rental.price_per_minute)}});
}));
app.post('/api/rentals/route',asyncRoute(async(req,res)=>{
  await ready();const parsed=z.object({rental_id:z.string().uuid(),point:z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)})}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:{message:'Joylashuv koordinatasi noto‘g‘ri.'}});
  const user=await requireUser(req,res);if(!user)return;
  const result=await db().query("UPDATE rentals SET route_points=CASE WHEN jsonb_array_length(route_points)>=250 THEN route_points ELSE route_points||$1::jsonb END WHERE id=$2 AND user_id=$3 AND status='active' RETURNING route_points",[JSON.stringify([parsed.data.point]),parsed.data.rental_id,user.id]);
  if(!result.rowCount)return res.status(404).json({error:{message:'Faol ijara topilmadi.'}});
  res.json({data:{route_points:result.rows[0].route_points}});
}));
app.get('/api/rentals/history',asyncRoute(async(req,res)=>{await ready();const user=await requireUser(req,res);if(!user)return;const rows=await db().query('SELECT r.*,s.scooter_code FROM rentals r JOIN scooters s ON s.id=r.scooter_id WHERE r.user_id=$1 ORDER BY r.start_time DESC LIMIT 100',[user.id]);res.json({data:rows.rows});}));
app.post('/api/demo/topup',asyncRoute(async(req,res)=>{
  await ready();const user=await requireUser(req,res);if(!user)return;
  const parsed=z.object({amount:z.number().int().min(1000).max(2_000_000),idempotency_key:z.string().uuid()}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:{message:'Demo summa 1 000 dan 2 000 000 so‘mgacha bo‘lsin.'}});
  const result=await transaction(async client=>{
    if((await getSetting('demo_mode',client))!=='true')return {status:409,error:'Demo rejimi hozir o‘chiq.'};
    const account=(await client.query('SELECT balance FROM users WHERE id=$1 FOR UPDATE',[user.id])).rows[0];
    const key=`demo-credit:${user.id}:${parsed.data.idempotency_key}`;
    const prior=await client.query('SELECT id FROM transactions WHERE idempotency_key=$1',[key]);
    if(prior.rowCount)return {status:200,balance:Number(account.balance),duplicate:true};
    const balance=Number(account.balance)+parsed.data.amount;
    await client.query('UPDATE users SET balance=$1 WHERE id=$2',[balance,user.id]);
    await client.query("INSERT INTO transactions(user_id,type,amount,balance_after,idempotency_key,description) VALUES($1,'demo_credit',$2,$3,$4,$5)",[user.id,parsed.data.amount,balance,key,'Demo sinov mablag‘i qo‘shildi · haqiqiy to‘lov emas']);
    return {status:200,balance,duplicate:false};
  });
  if(result.status!==200)return res.status(result.status).json({error:{message:result.error}});
  res.json({data:{balance:result.balance},message:result.duplicate?'Bu demo mablag‘ oldin qo‘shilgan.':'Demo mablag‘ qo‘shildi. Haqiqiy pul yechilmagan.'});
}));
app.post('/api/payments/topup',(_req,res)=>res.status(403).json({error:{message:'Haqiqiy to‘lov provayderi ulanmagan. Demo balans uchun /api/demo/topup endpointidan foydalaning.'}}));

app.get('/api/admin/dashboard',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;const q=await db().query("SELECT (SELECT count(*) FROM scooters)::int scooters,(SELECT count(*) FROM scooters WHERE status='available')::int available,(SELECT count(*) FROM scooters WHERE status='rented')::int rented,(SELECT count(*) FROM users WHERE role='user')::int users,(SELECT count(*) FROM rentals WHERE status='active')::int \"activeRentals\",COALESCE((SELECT sum(-amount) FROM transactions WHERE type IN ('unlock','rental_minute','hourly_pass')),0)::bigint revenue");res.json({data:{...q.rows[0],revenue:Number(q.rows[0].revenue),...(await getPricing())}});}));
app.get('/api/admin/users',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;res.json({data:(await db().query("SELECT id,name,email,role,balance,created_at FROM users ORDER BY created_at DESC")).rows.map(x=>({...x,balance:Number(x.balance)}))});}));
app.post('/api/admin/users/:id/topup',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;const p=z.object({amount:z.number().int().min(1000).max(10_000_000),note:z.string().trim().max(200).optional()}).safeParse(req.body);if(!p.success)return res.status(400).json({error:{message:'Miqdor 1 000 dan 10 000 000 so‘mgacha butun son bo‘lsin.'}});const out=await transaction(async c=>{const u=(await c.query('SELECT id,balance FROM users WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];if(!u)return null;const balance=Number(u.balance)+p.data.amount;await c.query('UPDATE users SET balance=$1 WHERE id=$2',[balance,u.id]);await c.query("INSERT INTO transactions(user_id,type,amount,balance_after,idempotency_key,description) VALUES($1,'admin_topup',$2,$3,$4,$5)",[u.id,p.data.amount,balance,`admin-topup:${randomBytes(18).toString('hex')}`,p.data.note||'Administrator balans to‘ldirdi']);return balance;});if(out===null)return res.status(404).json({error:{message:'Foydalanuvchi topilmadi.'}});res.json({data:{balance:out}});}));
app.get('/api/admin/rentals',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;res.json({data:(await db().query('SELECT r.*,s.scooter_code,u.name,u.email FROM rentals r JOIN scooters s ON s.id=r.scooter_id JOIN users u ON u.id=r.user_id ORDER BY r.start_time DESC LIMIT 500')).rows});}));
app.get('/api/admin/scooters',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;res.json({data:(await db().query('SELECT * FROM scooters ORDER BY scooter_code')).rows});}));
const scooterSchema=z.object({scooter_code:z.string().trim().min(2).max(40),model:z.string().trim().min(2).max(100),battery:z.number().int().min(0).max(100),latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),status:z.enum(['available','offline','maintenance']).default('available')});
app.post('/api/admin/scooters',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;const p=scooterSchema.safeParse(req.body);if(!p.success)return res.status(400).json({error:{message:'Samokat ma’lumotlarini tekshiring.'}});const appUrl=(process.env.PUBLIC_APP_URL||'http://localhost:3000').replace(/\/$/,'');const qr=`${appUrl}/map?scooter=${encodeURIComponent(p.data.scooter_code)}`;try{const r=await db().query('INSERT INTO scooters(scooter_code,model,battery,latitude,longitude,status,qr_code) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[p.data.scooter_code,p.data.model,p.data.battery,p.data.latitude,p.data.longitude,p.data.status,qr]);res.status(201).json({data:r.rows[0]});}catch(e){if((e as {code?:string}).code==='23505')return res.status(409).json({error:{message:'Bu samokat kodi avval ishlatilgan.'}});throw e;}}));
app.patch('/api/admin/scooters/:id',asyncRoute(async(req,res)=>{
  await ready();const admin=await requireUser(req,res,true);if(!admin)return;const p=scooterSchema.partial().safeParse(req.body);
  if(!p.success||!Object.keys(p.data||{}).length)return res.status(400).json({error:{message:'Samokat ma’lumotlarini tekshiring.'}});
  const fields=p.data as Record<string,unknown>;
  if(typeof fields.scooter_code==='string'){const appUrl=(process.env.PUBLIC_APP_URL||'http://localhost:3000').replace(/\/$/,'');fields.qr_code=`${appUrl}/map?scooter=${encodeURIComponent(fields.scooter_code)}`;}
  const values=Object.entries(fields);const result=await db().query(`UPDATE scooters SET ${values.map(([key],i)=>`${key}=$${i+1}`).join(',')} WHERE id::text=$${values.length+1} RETURNING *`,[...values.map(([,v])=>v),req.params.id]);
  if(!result.rowCount)return res.status(404).json({error:{message:'Samokat topilmadi.'}});res.json({data:result.rows[0]});
}));
app.delete('/api/admin/scooters/:id',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;const result=await db().query('DELETE FROM scooters s WHERE s.id::text=$1 AND NOT EXISTS(SELECT 1 FROM rentals r WHERE r.scooter_id=s.id)',[req.params.id]);if(!result.rowCount)return res.status(409).json({error:{message:'Samokat topilmadi yoki ijara tarixida ishlatilgan. Bunday samokatni “O‘chiq” holatiga o‘tkazing.'}});res.json({ok:true});}));
app.get('/api/admin/settings',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(admin)res.json({data:await getPricing()});}));
app.patch('/api/admin/settings',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;const p=z.object({unlock_fee:z.number().int().min(0).max(1_000_000).optional(),price_per_minute:z.number().int().min(1).max(1_000_000).optional(),hourly_price:z.number().int().min(1000).max(10_000_000).optional(),demo_mode:z.boolean().optional()}).safeParse(req.body);if(!p.success||!Object.keys(p.data||{}).length)return res.status(400).json({error:{message:'Tarif qiymatini tekshiring.'}});for(const [key,value] of Object.entries(p.data))await db().query('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value',[key,String(value)]);res.json({data:await getPricing()});}));
app.get('/api/admin/scooters/:id/qr',asyncRoute(async(req,res)=>{await ready();const admin=await requireUser(req,res,true);if(!admin)return;const row=(await db().query('SELECT scooter_code,qr_code FROM scooters WHERE id::text=$1',[req.params.id])).rows[0];if(!row)return res.status(404).json({error:{message:'Samokat topilmadi.'}});const appUrl=(process.env.PUBLIC_APP_URL||'http://localhost:3000').replace(/\/$/,'');const qr=`${appUrl}/map?scooter=${encodeURIComponent(row.scooter_code)}`;if(row.qr_code!==qr)await db().query('UPDATE scooters SET qr_code=$1 WHERE id::text=$2',[qr,req.params.id]);res.json({data:{scooter_code:row.scooter_code,qr_code:qr}});}));

app.get('/api-docs.json',(_req,res)=>res.json(docs));
app.use('/api-docs',swaggerUi.serve,swaggerUi.setup(docs,{customSiteTitle:'Scooter Rent API hujjatlari'}));
app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{const message=err instanceof Error?err.message:'Serverda kutilmagan xatolik yuz berdi.';if(!message.includes('DATABASE_URL'))console.error(err);res.status(message.includes('DATABASE_URL')?503:500).json({error:{message:message.includes('DATABASE_URL')?message:'Serverda xatolik yuz berdi. Birozdan so‘ng qayta urinib ko‘ring.'}});});

export const server=createServer(app);
export const io=new Server(server,{cors:{origin:apiOrigin}});
io.on('connection',socket=>socket.emit('scooter:status',{message:'Demo samokatlar jonli holati'}));
if(process.env.NODE_ENV!=='test' && !process.env.VERCEL) {
  if(pool)void ready().then(()=>console.log('Ma’lumotlar bazasi tayyor.')).catch(error=>console.error('Ma’lumotlar bazasini ulab bo‘lmadi:',error));
  server.listen(Number(process.env.PORT)||5000,()=>console.log('API http://localhost:5000/api | Swagger /api-docs'));
  setInterval(async()=>{if(!pool)return;try{await ready();const active=await db().query("SELECT id FROM rentals WHERE status='active'");for(const row of active.rows)await reconcileRental(row.id);}catch(e){console.error('Ijara hisoblash xatosi',e);}},1000).unref();
}
