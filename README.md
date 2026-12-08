# Scooter Rent

Toshkent uchun o‘zbekcha elektr samokat ijarasi demo ilovasi. Frontend va API server bitta loyiha papkasida joylashgan. Tashqi ma’lumotlar bazasi talab qilinmaydi.

## Ishga tushirish

Node.js 20+ va npm kerak.

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

Frontend: http://localhost:3000
API: http://localhost:5000/api
Swagger: http://localhost:5000/api-docs
Admin demo paneli: http://localhost:3000/admin

PowerShell’da `npm.ps1` bloklansa, `npm.cmd install` va `npm.cmd run dev` ishlating.

## Tuzilma

- `src/app`, `src/components`, `src/lib`: Next.js frontend.
- `server/index.ts`: Express API va demo Socket.IO server.
- `server/tsconfig.json`: API server build sozlamalari.

## Demo imkoniyatlari

- Login/register demo: haqiqiy akkaunt yaratilmaydi. Sessiya brauzerda vaqtincha saqlanadi.
- Hamyon va balans to‘ldirish: demo rejimi, haqiqiy pul o‘tkazilmaydi.
- Karta raqamini ko‘rsatish uchun `.env.local` dagi `NEXT_PUBLIC_PAYMENT_CARD_NUMBER` qiymatini to‘ldiring. To‘lov provayderi ulanmagan.
- Samokatlar va hududlar namuna ma’lumotlari; jonli GPS yoki jismoniy samokat boshqaruvi yo‘q.
- Yandex Maps uchun Yandex JavaScript API 3.0 kalitini `.env.local` faylidagi `NEXT_PUBLIC_YANDEX_MAPS_API_KEY` ga qo‘ying. Vercel’da shu nomdagi environment variable qo‘shib qayta deploy qiling. Kalitsiz holatda xarita OpenFreeMap’dan foydalanadi.

## Production build

```bash
npm run build
npm start
```

Demo ma’lumotlar server qayta ishga tushganda tiklanadi. Login/balans sessiya yopilganda o‘chadi.
