-- Shared reusable minute/body templates for Secretariat letters.
create table if not exists public.letter_minute_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  direction text not null default 'both' check (direction in ('incoming','outgoing','both')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists letter_minute_templates_direction_title_idx
  on public.letter_minute_templates (direction, title);

alter table public.letter_minute_templates enable row level security;
grant select, insert, update, delete on public.letter_minute_templates to authenticated;

create policy letter_minute_templates_staff_select
  on public.letter_minute_templates for select to authenticated
  using (
    public.current_app_role() in ('manager','expert')
    and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_disciplinary_committee)
  );

create policy letter_minute_templates_staff_insert
  on public.letter_minute_templates for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.current_app_role() in ('manager','expert')
    and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_disciplinary_committee)
  );

create policy letter_minute_templates_staff_update
  on public.letter_minute_templates for update to authenticated
  using (
    (created_by = auth.uid() or public.current_app_role() = 'manager')
    and public.current_app_role() in ('manager','expert')
    and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_disciplinary_committee)
  )
  with check (
    (created_by = auth.uid() or public.current_app_role() = 'manager')
    and public.current_app_role() in ('manager','expert')
    and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_disciplinary_committee)
  );

create policy letter_minute_templates_staff_delete
  on public.letter_minute_templates for delete to authenticated
  using (
    (created_by = auth.uid() or public.current_app_role() = 'manager')
    and public.current_app_role() in ('manager','expert')
    and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_disciplinary_committee)
  );
