-- Taxi lines, stations, driver assignments, and auxiliary driver name.
-- Additive only: existing driver and vehicle records are preserved.
alter table public.drivers add column if not exists auxiliary_driver_name text;
create table if not exists public.taxi_lines (
 id uuid primary key default gen_random_uuid(), name text not null, code text, description text,
 is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists taxi_lines_name_lower_uidx on public.taxi_lines (lower(name));
create unique index if not exists taxi_lines_code_uidx on public.taxi_lines (code) where code is not null and code <> '';
create table if not exists public.taxi_stations (
 id uuid primary key default gen_random_uuid(), line_id uuid not null references public.taxi_lines(id) on delete cascade,
 line_name text not null, name text not null, address text, description text, display_order integer not null default 0,
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create index if not exists taxi_stations_line_order_idx on public.taxi_stations (line_id, display_order, name);
create table if not exists public.driver_line_assignments (
 id uuid primary key default gen_random_uuid(), driver_id uuid not null references public.drivers(id) on delete cascade,
 line_id uuid not null references public.taxi_lines(id) on delete cascade, is_active boolean not null default true,
 assigned_at timestamptz not null default now(), assigned_by uuid references auth.users(id), unique (driver_id, line_id)
);
create index if not exists driver_line_assignments_driver_active_idx on public.driver_line_assignments (driver_id, is_active);
create index if not exists driver_line_assignments_line_active_idx on public.driver_line_assignments (line_id, is_active);
alter table public.taxi_lines enable row level security;
alter table public.taxi_stations enable row level security;
alter table public.driver_line_assignments enable row level security;
grant select on public.taxi_lines to anon, authenticated;
grant select on public.taxi_stations to anon, authenticated;
-- A narrow public view exposes only fields intended for citizen display, including to a signed-in driver.
create or replace view public.citizen_taxi_stations with (security_invoker = false) as
 select id, line_name, name, address, description, display_order
 from public.taxi_stations where is_active = true;
grant select on public.citizen_taxi_stations to anon, authenticated;
-- Admin/system manager needs read access to the driver names used in assignment controls.
drop policy if exists taxi_lines_admin_read_drivers on public.drivers;
create policy taxi_lines_admin_read_drivers on public.drivers for select to authenticated using (current_app_role() = 'manager');
grant select, insert, update, delete on public.taxi_lines to authenticated;
grant select, insert, update, delete on public.taxi_stations to authenticated;
grant select, insert, update, delete on public.driver_line_assignments to authenticated;
drop policy if exists taxi_lines_anon_read_active on public.taxi_lines;
create policy taxi_lines_anon_read_active on public.taxi_lines for select to anon using (is_active = true);
drop policy if exists taxi_lines_authenticated_read_scope on public.taxi_lines;
create policy taxi_lines_authenticated_read_scope on public.taxi_lines for select to authenticated using (
 current_app_role() in ('admin','manager','expert') or (is_active = true and exists (
 select 1 from public.driver_line_assignments a where a.line_id = taxi_lines.id and a.driver_id = current_driver_id() and a.is_active = true
 )));
drop policy if exists taxi_lines_staff_insert on public.taxi_lines;
create policy taxi_lines_staff_insert on public.taxi_lines for insert to authenticated with check (current_app_role() in ('admin','manager'));
drop policy if exists taxi_lines_staff_update on public.taxi_lines;
create policy taxi_lines_staff_update on public.taxi_lines for update to authenticated using (current_app_role() in ('admin','manager')) with check (current_app_role() in ('admin','manager'));
drop policy if exists taxi_lines_staff_delete on public.taxi_lines;
create policy taxi_lines_staff_delete on public.taxi_lines for delete to authenticated using (current_app_role() in ('admin','manager'));
drop policy if exists taxi_stations_anon_read_active on public.taxi_stations;
create policy taxi_stations_anon_read_active on public.taxi_stations for select to anon using (is_active = true);
drop policy if exists taxi_stations_authenticated_read_scope on public.taxi_stations;
create policy taxi_stations_authenticated_read_scope on public.taxi_stations for select to authenticated using (
 current_app_role() in ('admin','manager','expert') or (is_active = true and exists (
  select 1 from public.driver_line_assignments a where a.line_id = taxi_stations.line_id and a.driver_id = current_driver_id() and a.is_active = true
 ))
);
drop policy if exists taxi_stations_staff_insert on public.taxi_stations;
create policy taxi_stations_staff_insert on public.taxi_stations for insert to authenticated with check (current_app_role() in ('admin','manager'));
drop policy if exists taxi_stations_staff_update on public.taxi_stations;
create policy taxi_stations_staff_update on public.taxi_stations for update to authenticated using (current_app_role() in ('admin','manager')) with check (current_app_role() in ('admin','manager'));
drop policy if exists taxi_stations_staff_delete on public.taxi_stations;
create policy taxi_stations_staff_delete on public.taxi_stations for delete to authenticated using (current_app_role() in ('admin','manager'));
drop policy if exists driver_line_assignments_read_scope on public.driver_line_assignments;
create policy driver_line_assignments_read_scope on public.driver_line_assignments for select to authenticated using (current_app_role() in ('admin','manager') or driver_id = current_driver_id());
drop policy if exists driver_line_assignments_staff_insert on public.driver_line_assignments;
create policy driver_line_assignments_staff_insert on public.driver_line_assignments for insert to authenticated with check (current_app_role() in ('admin','manager'));
drop policy if exists driver_line_assignments_staff_update on public.driver_line_assignments;
create policy driver_line_assignments_staff_update on public.driver_line_assignments for update to authenticated using (current_app_role() in ('admin','manager')) with check (current_app_role() in ('admin','manager'));
drop policy if exists driver_line_assignments_staff_delete on public.driver_line_assignments;
create policy driver_line_assignments_staff_delete on public.driver_line_assignments for delete to authenticated using (current_app_role() in ('admin','manager'));
