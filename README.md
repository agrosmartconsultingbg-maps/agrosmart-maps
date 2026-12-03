# Агро Смарт Консултинг — карта на полета

Next.js (App Router) + TypeScript + Tailwind + Leaflet + Supabase.

## Старт

```bash
cp .env.example .env.local
npm install
npm run dev
```

В `.env.local` сложи anon ключа от Supabase → Project Settings → API.

## Структура

- `app` — страници и layout
- `components` — картата
- `lib/supabase` — клиент
- `types` — типове на таблиците
- `supabase/schema.sql` — схемата на базата

Бизнес логика още няма.
