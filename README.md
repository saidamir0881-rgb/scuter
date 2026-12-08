# Scooter Rent

Toshkent xaritasi, demo samokat ijarasi, serverda hisoblanadigan balans va administrator paneli. Demo samokatlar haqiqiy IoT qurilmalari emas; ular xaritada va interfeysda demo deb belgilangan.

## Mahalliy ishga tushirish

1. Node.js 20+ va PostgreSQL ma’lumotlar bazasi tayyorlang.
2. `.env.example` faylidan `.env.local` yarating va `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` ni kiriting.
3. `npm install` va `npm run dev` buyrug‘ini ishga tushiring.

Frontend `http://localhost:3000`, API `http://localhost:5000/api`, Swagger `http://localhost:5000/api-docs` manzillarida ishlaydi. Birinchi API so‘rovida jadvallar yaratiladi va demo rejimi yoqilgan bo‘lsa, xarita uchun 48 ta sinov samokati qo‘shiladi.

## Demo ijara

- Minutlik tarif: 1 990 so‘m ochish haqi; to‘liq o‘tgan har daqiqa: 1 000 so‘m.
- Soatlik tarif: 45 000 so‘m / 60 daqiqa (admin paneldan o‘zgaradi); tanlanganda oldindan yechiladi va 60 daqiqada ijara tugaydi. Erta tugatganda soatlik to‘lov qaytarilmaydi.
- Ijarani boshlash uchun balans kamida boshlang‘ich to‘lov va bir daqiqalik haqni qoplashi kerak.
- Samokat, balans, ijara va tranzaksiyalar PostgreSQL’da saqlanadi. Daqiqa hisobi va balansdan yechish serverda bajariladi.
- Balans keyingi minutlik to‘lovga yetmasa, oxirgi to‘langan daqiqa chegarasida ijara avtomatik tugaydi.
- Foydalanuvchi hamyondagi `Demo balans qo‘shish` tugmasidan virtual sinov mablag‘i qo‘sha oladi; bu tranzaksiya tarixida alohida ko‘rinadi.
- Administrator `Admin → Foydalanuvchilar` bo‘limidan ham balans qo‘sha oladi.
- To‘lov provayderi ulanmagan; virtual mablag‘ demo deb belgilanadi, karta yoki haqiqiy to‘lov muvaffaqiyati deb ko‘rsatilmaydi.

## Administrator

`ADMIN_EMAIL` va kuchli `ADMIN_PASSWORD` ni backend ishga tushishidan oldin o‘rnating. Shu email allaqachon bazada bo‘lsa, u admin roliga ko‘tariladi. Administrator `/login` orqali shu ma’lumotlar bilan kiradi va `/admin` sahifasidan tarif, demo rejimi, samokatlar, QR kodlar, foydalanuvchi balanslari va ijara tarixini boshqaradi.

## Supabase va Vercel deploy

API Express backend Vercel serverless function ichida ishlaydi; alohida API server hosti shart emas. Supabase **Database → Connect** bo‘limidan server uchun pooled PostgreSQL connection string oling. Vercel loyihasining Production va Preview muhitlariga `DATABASE_URL`, `DATABASE_SSL=require`, `DATABASE_SSL_CA`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `FRONTEND_URL` va `PUBLIC_APP_URL` environment qiymatlarini qo‘shing. `DATABASE_SSL_CA` uchun Supabase Dashboard → **Database → Settings → SSL Configuration** bo‘limidan yuklab olingan CA PEM sertifikatini to‘liq joylashtiring; Node.js sertifikat zanjirini tekshirishda davom etadi. `FRONTEND_URL` va `PUBLIC_APP_URL` qiymatlari Vercel domeni bo‘lsin; `DATABASE_URL` va admin paroli server-only secret bo‘lib qolishi kerak. `NEXT_PUBLIC_API_URL` ni qo‘shmang: productionda brauzer API’ni shu domendagi `/api` orqali chaqiradi.

Deploydan so‘ng `/api/health` `database: connected` qaytaradi. Birinchi API so‘rovida schema yaratiladi, admin hisob sozlanadi va demo rejimi yoqilgan bo‘lsa, 48 ta demo samokat kiritiladi. Production sozlamalarini o‘zgartirgach Vercel deploymentni qayta ishga tushiring.

`DATABASE_URL` va admin paroli bo‘lmasa, API balans yoki ijara ma’lumotlarini xotirada vaqtincha saqlamaydi; u aniq 503 xatosi qaytaradi.

## Tekshiruv

```powershell
npm test
npm run build
```
