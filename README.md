# Агро Смарт Консултинг — карта на полета

Хранилище за приложението на Агро Смарт Консултинг България ЕООД.

## База

Схемата е в `supabase/schema.sql`. Пуска се веднъж в SQL Editor на проекта `agrosmartconsultingbg-maps`.

След регистрация на админа:

```sql
update public.profiles
set role = 'admin'
where email = 'agrosmartconsultingbg@gmail.com';
```

## Структура

- `profiles` — акаунти (admin / client)
- `clients` — стопанства
- `fields` — полета с полигон (PostGIS)
- `treatments` — обработки и снимки на клиента
- `visits` — огледи, само за админ
