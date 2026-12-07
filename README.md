# Scooter Rent — ishlab chiqish yo‘riqnomasi

Toshkent uchun o‘zbekcha elektr samokat ijarasi platformasining monorepo boshlang‘ich versiyasi. Interfeys, Express API, Swagger, Postgres migratsiyasi va namuna rejimi mavjud.

## Hozir ishlaydigan qismlar

- Next.js sahifalari: bosh sahifa, xarita, tariflar, demo boshqaruv paneli.
- Express API: `/api/health`, `/api/scooters`, `/api/scooters/:id`, `/api/pricing`, `/api/zones`, `/api/admin/dashboard`, demo ijara boshlash/yakunlash va demo top-up.
- `/api-docs` Swagger UI: amaldagi API yo‘llarini sinash mumkin.
- Supabase sozlanganda samokatlar, tariflar, zonalar va dashboard o‘qishlari Supabase’dan olinadi; sozlanmaganda namuna ma’lumotlari ishlaydi.
- Leaflet va OpenStreetMap, Tashkent markazidagi demo markerlar. Namuna poligonlari rasmiy cheklov emas.
- Demo to‘lov hech qanday haqiqiy pul o‘tkazmaydi.
- SQL migratsiyada jadvallar, indekslar, RLS, profil triggeri va ijara uchun DB funksiyalari.

## Kerakli dasturlar

Node.js 20+, npm va Supabase loyihasi (Supabase ulanishi uchun).

## O‘rnatish va ishga tushirish

```bash
npm install
Copy-Item .env.example .env
npm run dev
```

Frontend: http://localhost:3000  
Backend: http://localhost:5000  
Swagger: http://localhost:5000/api-docs  
Health: http://localhost:5000/api/health  
Admin demo panel: http://localhost:3000/admin
Hamyon (login qilgandan keyin): http://localhost:3000/wallet

Agar PowerShell’da `npm.ps1` bajarish siyosati to‘sqinlik qilsa, `npm.cmd install` va `npm.cmd run dev` ishlating.

## Supabase ulash

1. Supabase’da yangi loyiha yarating.
2. Project Settings → API bo‘limidan Project URL va publishable key oling.
3. Frontend uchun `frontend/.env.local` faylida `NEXT_PUBLIC_SUPABASE_URL` va `NEXT_PUBLIC_SUPABASE_ANON_KEY` qiymatlarini kiriting. Backend uchun ildizdagi `.env` faylida `SUPABASE_URL` va `SUPABASE_ANON_KEY` ni kiriting. Publishable key `ANON_KEY` nomli sozlamada ishlatilishi mumkin.
4. `SUPABASE_SERVICE_ROLE_KEY` ni faqat backend muhitiga kiriting. Uni `NEXT_PUBLIC_` bilan boshlamang va repoga qo‘shmang.
5. SQL Editor’da `supabase/migrations/202612040001_initial.sql` faylini bajaring. CLI orqali yuborish uchun Supabase CLI login tokeni va loyihaning haqiqiy database paroli kerak bo‘ladi.
6. Dashboard → Authentication → Users orqali foydalanuvchi yarating. Trigger `profiles` qatorini avtomatik hosil qiladi.
7. Admin rolini server tarafdan ishonchli usulda belgilang; foydalanuvchi yuborgan role qiymatiga ishonmang.

Lokal `.env` ni versiya nazoratiga qo‘shmang. SQL migratsiya ishlab chiqish uchun asos bo‘lib, prod muhitga qo‘llashdan oldin RLS/role siyosatini tekshirish kerak.

## Karta va to‘lovlar

Karta.uz uchun rasmiy ochiq API yoki foydalanish ruxsatini tasdiqlaydigan manba ushbu repoda mavjud emas. Shuning uchun Leaflet + OpenStreetMap ishlatilgan. Map provider almashtirish mumkin. Payme/Click bilan haqiqiy to‘lov integratsiyasi yo‘q; top-up endpoint simulyatsiya.

## API misollari

```http
GET http://localhost:5000/api/scooters
GET http://localhost:5000/api/zones
POST http://localhost:5000/api/rentals/start
Content-Type: application/json

{"scooter_id":"SCOOTER-001"}
```

```http
POST http://localhost:5000/api/payments/topup
Content-Type: application/json

{"amount":50000,"outcome":"success"}
```

## Holat va cheklovlar

Bu versiya to‘liq ishlab chiqarish tizimi emas. Supabase konfiguratsiyasi bo‘lmasa, demo ma’lumotlar ishlatiladi. Ro‘yxatdan o‘tish/kirish UI, JWT bilan himoyalangan foydalanuvchi oqimi, barcha admin CRUD, Storage upload, haqiqiy rent/wallet tranzaksiyalarini API orqali RPC bilan chaqirish, polygon geofence server tekshiruvi, QR kamera skaneri, haqiqiy Socket.IO telemetriyasi, to‘liq OpenAPI sxemalari va avtomatlashtirilgan testlar keyingi bosqichga qolgan. Jismoniy samokat boshqarilmaydi.

## Xarita provayderi

/map sahifasi MapLibre GL va OpenFreeMap’ning Liberty vektor xaritasidan foydalanadi. Kalit talab qilinmaydi; kattalashtirish, kompas, joylashuv, samokat markerlari va ko‘rgazmali demo poligonlari bor. OpenFreeMap, OpenMapTiles va OpenStreetMap manba yozuvlari xarita boshqaruvlarida ko‘rsatiladi.

OpenFreeMap yuklanmasa, Leaflet + OpenStreetMap zaxira sifatida mavjud. Yandex kaliti sinovda Invalid api key javobini qaytargani uchun loyiha hozir OpenFreeMap’da ishlaydi. Demo poligonlar rasmiy cheklov zonalari emas.

Demo karta raqamini ko‘rsatish uchun .env faylidagi NEXT_PUBLIC_PAYMENT_CARD_NUMBER qiymatiga raqamni kiriting. Hamyon demo rejimida balansni brauzer sessiyasida oshiradi; haqiqiy to‘lov amalga oshmaydi, akkaunt va balans serverda saqlanmaydi.
