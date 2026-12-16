create table if not exists public.taxi_lost_items (
  id uuid primary key default gen_random_uuid(),
  receipt_code text not null unique,
  report_kind text not null check (report_kind in ('lost','found')),
  item_description text not null check (char_length(btrim(item_description)) between 5 and 1500),
  incident_at timestamptz not null,
  taxi_row_no text,
  plate text,
  reporter_name text,
  reporter_phone text,
  driver_id uuid references public.drivers(id) on delete set null,
  reporter_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'ثبت‌شده' check (status in ('ثبت‌شده','در حال بررسی','پیدا شده','آماده تحویل','تحویل شد','مختومه')),
  staff_note text,
  found_at timestamptz,
  delivered_to text,
  delivered_phone text,
  delivered_at timestamptz,
  delivery_receipt_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint lost_item_contact_check check (
    (report_kind = 'lost' and reporter_name is not null and reporter_phone is not null and driver_id is null)
    or (report_kind = 'found' and driver_id is not null)
  )
);
create index if not exists taxi_lost_items_status_created_idx on public.taxi_lost_items(status, created_at desc);
create index if not exists taxi_lost_items_kind_incident_idx on public.taxi_lost_items(report_kind, incident_at desc);
alter table public.taxi_lost_items enable row level security;
grant insert on public.taxi_lost_items to anon;
grant select, insert, update on public.taxi_lost_items to authenticated;
drop policy if exists "Public citizens can submit lost item reports" on public.taxi_lost_items;
create policy "Public citizens can submit lost item reports" on public.taxi_lost_items for insert to anon
with check (report_kind = 'lost' and reporter_user_id is null and driver_id is null and status = 'ثبت‌شده');
drop policy if exists "Drivers can submit found item reports" on public.taxi_lost_items;
create policy "Drivers can submit found item reports" on public.taxi_lost_items for insert to authenticated
with check (
  report_kind = 'found' and status = 'ثبت‌شده' and reporter_user_id = (select auth.uid())
  and driver_id = (select p.driver_id from public.profiles p where p.user_id = (select auth.uid()) and p.role = 'driver' and p.is_active = true and p.approval_status = 'approved')
  and driver_id is not null
);
drop policy if exists "Drivers can view their found item reports" on public.taxi_lost_items;
create policy "Drivers can view their found item reports" on public.taxi_lost_items for select to authenticated
using (report_kind = 'found' and driver_id = (select p.driver_id from public.profiles p where p.user_id = (select auth.uid()) and p.role = 'driver'));
drop policy if exists "Organization staff can view lost item reports" on public.taxi_lost_items;
create policy "Organization staff can view lost item reports" on public.taxi_lost_items for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id = (select auth.uid()) and p.is_active = true and p.approval_status = 'approved' and p.role in ('admin','manager','expert')));
drop policy if exists "Organization staff can update lost item reports" on public.taxi_lost_items;
create policy "Organization staff can update lost item reports" on public.taxi_lost_items for update to authenticated
using (exists (select 1 from public.profiles p where p.user_id = (select auth.uid()) and p.is_active = true and p.approval_status = 'approved' and p.role in ('admin','manager','expert')))
with check (exists (select 1 from public.profiles p where p.user_id = (select auth.uid()) and p.is_active = true and p.approval_status = 'approved' and p.role in ('admin','manager','expert')));
