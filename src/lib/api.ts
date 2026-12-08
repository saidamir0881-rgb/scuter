export const API_BASE = process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:5000/api' : '/api');
const TOKEN_KEY = 'scooter-auth-token';
const LOCAL_DEMO_KEY = 'scooter-local-demo-mode';
const STORE_KEY = 'scooter-browser-demo-store-v1';
type LocalUser = { id:string; name:string; email:string; password_hash:string; role:'user'; balance:number };
type LocalScooter = { id:string; scooter_code:string; model:string; battery:number; latitude:number; longitude:number; status:string; qr_code:string };
type LocalRental = { id:string; user_id:string; scooter_id:string; scooter_code:string; status:'active'|'completed'; tariff:'minute'|'hour'; start_time:string; end_time:string|null; unlock_fee:number; price_per_minute:number; hourly_price:number; billed_minutes:number; total_price:number; ended_reason:string|null; battery_drain_intervals?:number; route_points:Array<{latitude:number;longitude:number}> };
type LocalTx = { id:string; user_id:string; rental_id:string|null; type:string; amount:number; balance_after:number; idempotency_key:string; description:string; created_at:string };
type LocalStore = { users:LocalUser[]; sessions:Record<string,string>; scooters:LocalScooter[]; rentals:LocalRental[]; transactions:LocalTx[]; settings:{unlock_fee:number;price_per_minute:number;hourly_price:number;demo_mode:boolean} };

export function getAuthToken() { return typeof window === 'undefined' ? '' : window.localStorage.getItem(TOKEN_KEY) || ''; }
export function saveAuthToken(token: string) { window.localStorage.setItem(TOKEN_KEY, token); }
export function clearAuthToken() { window.localStorage.removeItem(TOKEN_KEY); }
export function usesLocalDemo() { return typeof window !== 'undefined' && window.localStorage.getItem(LOCAL_DEMO_KEY)==='true'; }
function activateLocalDemo(){if(typeof window!=='undefined')window.localStorage.setItem(LOCAL_DEMO_KEY,'true');}

function createScooters(): LocalScooter[] {
  const center={latitude:41.31,longitude:69.267};
  return Array.from({length:48},(_,index)=>{
    const angle=index*Math.PI*(3-Math.sqrt(5));const radius=220+4100*Math.sqrt((index+.5)/48);
    const latitude=center.latitude+(radius/111320)*Math.sin(angle);const longitude=center.longitude+(radius/(111320*Math.cos(center.latitude*Math.PI/180)))*Math.cos(angle);const code=`SC-${String(index+1).padStart(3,'0')}`;
    return{id:`local-${code}`,scooter_code:code,model:'Elektr samokat',battery:55+(index*17)%45,latitude,longitude,status:'available',qr_code:`scuter://scooter/${code}`};
  });
}
function getStore():LocalStore {
  const raw=window.localStorage.getItem(STORE_KEY);
  if(raw){try{return JSON.parse(raw) as LocalStore;}catch{window.localStorage.removeItem(STORE_KEY);}}
  return{users:[],sessions:{},scooters:createScooters(),rentals:[],transactions:[],settings:{unlock_fee:1990,price_per_minute:1000,hourly_price:45000,demo_mode:true}};
}
function saveStore(store:LocalStore){window.localStorage.setItem(STORE_KEY,JSON.stringify(store));}
function localResponse<T>(data:T,message?:string){return{data,...(message?{message}:{})};}
function minutesSince(start:string,now=Date.now()){return Math.max(0,Math.floor((now-new Date(start).getTime())/60_000));}
function moneyError(message:string):never{throw new Error(message);}
function applyLocalBatteryDrain(store:LocalStore,rental:LocalRental,elapsedMinutes:number){const previous=Number(rental.battery_drain_intervals||0);const intervals=Math.max(previous,Math.floor(Math.max(0,elapsedMinutes)/10));const drain=Math.max(0,intervals-previous);const scooter=store.scooters.find(item=>item.id===rental.scooter_id);if(scooter&&drain)scooter.battery=Math.max(0,scooter.battery-drain);rental.battery_drain_intervals=intervals;}
async function passwordHash(value:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
function makeTx(store:LocalStore,userId:string,type:string,amount:number,balance:number,description:string,key:string,rentalId:string|null=null){if(store.transactions.some(tx=>tx.idempotency_key===key))return;store.transactions.unshift({id:crypto.randomUUID(),user_id:userId,rental_id:rentalId,type,amount,balance_after:balance,description,idempotency_key:key,created_at:new Date().toISOString()});}
function closeLocalRental(store:LocalStore,rental:LocalRental,reason:string,elapsed=minutesSince(rental.start_time)){
  const user=store.users.find(item=>item.id===rental.user_id);const scooter=store.scooters.find(item=>item.id===rental.scooter_id);if(!user)moneyError('Hisob topilmadi.');
  applyLocalBatteryDrain(store,rental,elapsed);
  if(rental.tariff==='hour'){
    rental.billed_minutes=Math.min(60,elapsed);rental.total_price=rental.unlock_fee+rental.hourly_price;
  }else{
    const due=Math.max(0,elapsed-rental.billed_minutes);const payable=Math.min(due,Math.floor(user.balance/rental.price_per_minute));
    for(let i=0;i<payable;i++){user.balance-=rental.price_per_minute;rental.billed_minutes++;makeTx(store,user.id,'rental_minute',-rental.price_per_minute,user.balance,`Ijara · ${rental.billed_minutes}-daqiqa`,`${rental.id}:minute:${rental.billed_minutes}`,rental.id);}
    rental.total_price=rental.unlock_fee+rental.billed_minutes*rental.price_per_minute;
  }
  rental.status='completed';rental.end_time=new Date().toISOString();rental.ended_reason=reason;if(scooter)scooter.status='available';
  return{id:rental.id,status:'completed',scooter_code:rental.scooter_code,start_time:rental.start_time,end_time:rental.end_time,duration_minutes:rental.billed_minutes,unlock_fee:rental.unlock_fee,rental_price:rental.total_price-rental.unlock_fee,total_price:rental.total_price,balance:user.balance,ended_reason:reason,tariff:rental.tariff,route_points:rental.route_points||[]};
}
function reconcileLocal(store:LocalStore,rental:LocalRental){
  const elapsed=minutesSince(rental.start_time);
  applyLocalBatteryDrain(store,rental,elapsed);
  if(rental.tariff==='hour')return elapsed>=60?closeLocalRental(store,rental,'hour_complete',60):rental;
  const user=store.users.find(item=>item.id===rental.user_id);if(!user)return rental;
  const due=Math.max(0,elapsed-rental.billed_minutes);const payable=Math.min(due,Math.floor(user.balance/rental.price_per_minute));
  for(let i=0;i<payable;i++){user.balance-=rental.price_per_minute;rental.billed_minutes++;makeTx(store,user.id,'rental_minute',-rental.price_per_minute,user.balance,`Ijara · ${rental.billed_minutes}-daqiqa`,`${rental.id}:minute:${rental.billed_minutes}`,rental.id);}
  rental.total_price=rental.unlock_fee+rental.billed_minutes*rental.price_per_minute;
  if(payable<due||user.balance<rental.price_per_minute)return closeLocalRental(store,rental,'balance_exhausted',rental.billed_minutes);
  return rental;
}
function currentLocalUser(store:LocalStore,token:string){const userId=store.sessions[token];return store.users.find(item=>item.id===userId)||null;}

async function localDemoFetch<T>(path:string,init:RequestInit,token:string):Promise<T>{
  const store=getStore();const body=init.body?JSON.parse(String(init.body)):{};const method=(init.method||'GET').toUpperCase();
  if(path==='/auth/register'&&method==='POST'){
    const email=String(body.email||'').trim().toLowerCase();if(store.users.some(user=>user.email===email))moneyError('Bu email bilan hisob mavjud.');
    const user:LocalUser={id:crypto.randomUUID(),name:String(body.name||email.split('@')[0]),email,password_hash:await passwordHash(String(body.password||'')),role:'user',balance:0};const localToken=crypto.randomUUID();store.users.push(user);store.sessions[localToken]=user.id;saveStore(store);
    return localResponse({user:{id:user.id,name:user.name,email:user.email,role:user.role,balance:user.balance},token:localToken},'Mahalliy demo hisob yaratildi.') as T;
  }
  if(path==='/auth/login'&&method==='POST'){
    const user=store.users.find(item=>item.email===String(body.email||'').trim().toLowerCase());if(!user||user.password_hash!==await passwordHash(String(body.password||'')))moneyError('Email yoki parol noto‘g‘ri.');
    const localToken=crypto.randomUUID();store.sessions[localToken]=user.id;saveStore(store);return localResponse({user:{id:user.id,name:user.name,email:user.email,role:user.role,balance:user.balance},token:localToken}) as T;
  }
  if(path==='/auth/logout'&&method==='POST'){delete store.sessions[token];saveStore(store);return{ok:true} as T;}
  if(path==='/scooters'&&method==='GET'){saveStore(store);return{data:store.scooters,source:'demo',mode:'demo-local'} as T;}
  if(path==='/pricing'&&method==='GET')return{data:store.settings} as T;
  if(path==='/zones'&&method==='GET')return{data:[{id:'ride-area',type:'RIDE_AREA'},{id:'outside-ride-area',type:'NO_RIDE'}]} as T;
  if(path==='/payments/topup')moneyError('Haqiqiy to‘lov provayderi ulanmagan. Demo balans qo‘shish tugmasidan foydalaning.');
  const user=currentLocalUser(store,token);
  if(path==='/me'&&method==='GET'){if(!user)moneyError('Hisobga qayta kiring.');return localResponse({id:user.id,name:user.name,email:user.email,role:user.role,balance:user.balance}) as T;}
  if(path==='/me/transactions'&&method==='GET'){if(!user)moneyError('Hisobga qayta kiring.');return{data:store.transactions.filter(tx=>tx.user_id===user.id)} as T;}
  if(path==='/demo/topup'&&method==='POST'){
    if(!user)moneyError('Hisobga qayta kiring.');if(!store.settings.demo_mode)moneyError('Demo rejimi hozir o‘chiq.');const amount=Number(body.amount);if(!Number.isSafeInteger(amount)||amount<1000||amount>2_000_000)moneyError('Demo summa 1 000 dan 2 000 000 so‘mgacha bo‘lsin.');
    const key=String(body.idempotency_key||crypto.randomUUID());const duplicate=store.transactions.some(tx=>tx.idempotency_key===`demo-credit:${user.id}:${key}`);if(!duplicate){user.balance+=amount;makeTx(store,user.id,'demo_credit',amount,user.balance,'Demo mablag‘ qo‘shildi · haqiqiy to‘lov emas',`demo-credit:${user.id}:${key}`);}saveStore(store);return localResponse({balance:user.balance},duplicate?'Bu demo mablag‘ oldin qo‘shilgan.':'Demo mablag‘ qo‘shildi. Haqiqiy pul yechilmagan.') as T;
  }
  if(path==='/rentals/start'&&method==='POST'){
    if(!user)moneyError('Hisobga qayta kiring.');if(!store.settings.demo_mode)moneyError('Demo rejimi hozir o‘chiq.');const scooter=store.scooters.find(item=>item.id===body.scooter_id||item.scooter_code===body.scooter_id);if(!scooter)moneyError('Samokat topilmadi.');if(scooter.status!=='available')moneyError('Samokat hozir ijaraga mavjud emas.');if(store.rentals.some(item=>item.user_id===user.id&&item.status==='active'))moneyError('Sizda allaqachon faol ijara bor.');
    const tariff=body.tariff==='hour'?'hour':'minute';const advance=tariff==='hour'?store.settings.hourly_price:0;const minimum=store.settings.unlock_fee+advance+(tariff==='minute'?store.settings.price_per_minute:0);if(user.balance<minimum)moneyError(`Tarifni boshlash uchun kamida ${minimum.toLocaleString('uz-UZ')} so‘m demo balans kerak.`);
    user.balance-=store.settings.unlock_fee+advance;const startPoint=body.start_position||{latitude:scooter.latitude,longitude:scooter.longitude};const rental:LocalRental={id:crypto.randomUUID(),user_id:user.id,scooter_id:scooter.id,scooter_code:scooter.scooter_code,status:'active',tariff,start_time:new Date().toISOString(),end_time:null,unlock_fee:store.settings.unlock_fee,price_per_minute:store.settings.price_per_minute,hourly_price:store.settings.hourly_price,billed_minutes:0,total_price:store.settings.unlock_fee+advance,ended_reason:null,battery_drain_intervals:0,route_points:[startPoint]};store.rentals.unshift(rental);scooter.status='rented';makeTx(store,user.id,'unlock',-rental.unlock_fee,user.balance+advance,`Samokatni ochish · ${scooter.scooter_code}`,`${rental.id}:unlock`,rental.id);if(advance)makeTx(store,user.id,'hourly_pass',-advance,user.balance,`Soatlik tarif · ${scooter.scooter_code}`,`${rental.id}:hour`,rental.id);saveStore(store);return localResponse({...rental,battery:scooter.battery,balance:user.balance,source:'demo-local'},'Demo samokat yoqildi. Ijara boshlandi.') as T;
  }
  if(path==='/rentals/route'&&method==='POST'){
    if(!user)moneyError('Hisobga qayta kiring.');const rental=store.rentals.find(item=>item.id===body.rental_id&&item.user_id===user.id&&item.status==='active');if(!rental)moneyError('Faol ijara topilmadi.');const point=body.point;if(!point||!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude))moneyError('Joylashuv koordinatasi noto‘g‘ri.');rental.route_points=rental.route_points||[];const previous=rental.route_points[rental.route_points.length-1];if(rental.route_points.length<250&&(!previous||Math.abs(previous.latitude-point.latitude)>0.00005||Math.abs(previous.longitude-point.longitude)>0.00005))rental.route_points.push({latitude:point.latitude,longitude:point.longitude});saveStore(store);return localResponse({route_points:rental.route_points}) as T;
  }
  if(path==='/rentals/current'&&method==='GET'){
    if(!user)moneyError('Hisobga qayta kiring.');let rental=store.rentals.find(item=>item.user_id===user.id&&item.status==='active');if(rental){reconcileLocal(store,rental);saveStore(store);if(rental.status==='active'){const scooter=store.scooters.find(item=>item.id===rental.scooter_id);return localResponse({...rental,battery:scooter?.battery??0,balance:user.balance}) as T;}}
    const last=store.rentals.find(item=>item.user_id===user.id&&item.status==='completed'&&item.end_time&&Date.now()-new Date(item.end_time).getTime()<600_000);saveStore(store);if(!last)return{data:null} as T;const invoice={id:last.id,status:last.status,scooter_code:last.scooter_code,start_time:last.start_time,end_time:last.end_time,duration_minutes:last.billed_minutes,unlock_fee:last.unlock_fee,rental_price:last.total_price-last.unlock_fee,total_price:last.total_price,balance:user.balance,tariff:last.tariff,route_points:last.route_points||[],auto_ended:true};return localResponse(invoice) as T;
  }
  if(path==='/rentals/end'&&method==='POST'){
    if(!user)moneyError('Hisobga qayta kiring.');const rental=store.rentals.find(item=>item.user_id===user.id&&item.status==='active'&&(!body.rental_id||item.id===body.rental_id));if(!rental)moneyError('Faol ijara topilmadi.');const elapsed=minutesSince(rental.start_time);const invoice=closeLocalRental(store,rental,'manual',elapsed);saveStore(store);return localResponse(invoice,'Ijara yakunlandi.') as T;
  }
  if(path==='/rentals/history'&&method==='GET'){if(!user)moneyError('Hisobga qayta kiring.');return{data:store.rentals.filter(item=>item.user_id===user.id)} as T;}
  moneyError('Demo API ushbu amalni qo‘llamaydi.');
}

export async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const token = getAuthToken();
  if (token) headers.set('authorization', `Bearer ${token}`);
  let response:Response;
  try{response=await fetch(`${API_BASE}${path}`,{...init,headers,cache:'no-store'});}catch{activateLocalDemo();return localDemoFetch<T>(path,init,token);}
  if(response.status===404){activateLocalDemo();return localDemoFetch<T>(path,init,token);}
  let result:any;try{result=await response.json();}catch{result={};}
  if(!response.ok)throw new Error(result?.error?.message||'So‘rov bajarilmadi.');
  if(typeof window!=='undefined')window.localStorage.removeItem(LOCAL_DEMO_KEY);
  return result as T;
}

export async function apiLogout() { try { await apiFetch('/auth/logout', { method: 'POST' }); } catch { /* local sign out still succeeds */ } clearAuthToken(); }
