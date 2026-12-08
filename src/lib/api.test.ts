import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, saveAuthToken, usesLocalDemo } from './api';

const values = new Map<string,string>();
const localStorageMock = {
  getItem:(key:string)=>values.get(key)??null,
  setItem:(key:string,value:string)=>{values.set(key,String(value));},
  removeItem:(key:string)=>{values.delete(key);},
};

describe('brauzer demo ijara oqimi',()=>{
  beforeEach(()=>{
    values.clear();
    Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:localStorageMock}});
    vi.stubGlobal('fetch',vi.fn(async()=>new Response('',{status:404})));
  });

  it('demo pul qo‘shadi, minutlik samokatni yoqadi va daqiqani balansdan hisoblaydi',async()=>{
    const auth=await apiFetch<{data:{user:{id:string};token:string}}>('/auth/register',{method:'POST',body:JSON.stringify({name:'Demo user',email:'demo@example.uz',password:'password123'})});
    saveAuthToken(auth.data.token);
    const topup=await apiFetch<{data:{balance:number}}>('/demo/topup',{method:'POST',body:JSON.stringify({amount:50000,idempotency_key:'1ae9a483-8fda-4c42-a84f-e8ad5ed4f976'})});
    expect(topup.data.balance).toBe(50000);
    const fleet=await apiFetch<{data:Array<{id:string}>}>('/scooters');
    const started=await apiFetch<{data:{id:string;balance:number}}>('/rentals/start',{method:'POST',body:JSON.stringify({scooter_id:fleet.data[0].id,tariff:'minute'})});
    expect(started.data.balance).toBe(48010);
    const store=JSON.parse(values.get('scooter-browser-demo-store-v1')!);
    store.rentals[0].start_time=new Date(Date.now()-61_000).toISOString();
    values.set('scooter-browser-demo-store-v1',JSON.stringify(store));
    const current=await apiFetch<{data:{total_price:number;balance:number;status:string}}>('/rentals/current');
    expect(current.data.status).toBe('active');
    expect(current.data.total_price).toBe(2990);
    expect(current.data.balance).toBe(47010);
    expect(usesLocalDemo()).toBe(true);
  });

  it('soatlik tarifni tanlasa to‘lovni oldindan olib, bir soatdan keyin ijara tugaydi',async()=>{
    const auth=await apiFetch<{data:{token:string}}>('/auth/register',{method:'POST',body:JSON.stringify({name:'Hourly user',email:'hour@example.uz',password:'password123'})});
    saveAuthToken(auth.data.token);
    await apiFetch('/demo/topup',{method:'POST',body:JSON.stringify({amount:60000,idempotency_key:'2ae9a483-8fda-4c42-a84f-e8ad5ed4f976'})});
    const fleet=await apiFetch<{data:Array<{id:string}>}>('/scooters');
    const started=await apiFetch<{data:{balance:number}}>('/rentals/start',{method:'POST',body:JSON.stringify({scooter_id:fleet.data[0].id,tariff:'hour'})});
    expect(started.data.balance).toBe(13010);
    const store=JSON.parse(values.get('scooter-browser-demo-store-v1')!);
    store.rentals[0].start_time=new Date(Date.now()-3_601_000).toISOString();
    values.set('scooter-browser-demo-store-v1',JSON.stringify(store));
    const current=await apiFetch<{data:{status:string;duration_minutes:number;total_price:number}}>('/rentals/current');
    expect(current.data.status).toBe('completed');
    expect(current.data.duration_minutes).toBe(60);
    expect(current.data.total_price).toBe(46990);
  });
});
