-- Бележка към всеки профил, която администраторът въвежда свободно.
-- Достъп само за администратори (public.is_admin()), същият модел като останалите таблици.

create table if not exists public.profile_notes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 500),
  updated_at timestamptz not null default now()
);

alter table public.profile_notes enable row level security;

drop policy if exists profile_notes_admin_all on public.profile_notes;
create policy profile_notes_admin_all
  on public.profile_notes
  for all
  using (public.is_admin())
  with check (public.is_admin());
