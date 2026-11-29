-- Private driver profile photos. Drivers upload only to their own user-id folder;
-- managers and experts can read signed URLs for identification inside the system.
create table if not exists public.profile_photos (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  driver_id uuid references public.drivers(id) on delete set null,
  storage_path text not null unique,
  updated_at timestamptz not null default now()
);

alter table public.profile_photos enable row level security;
revoke all on public.profile_photos from anon, authenticated;
grant select, insert, update, delete on public.profile_photos to authenticated;

drop policy if exists profile_photos_select_self_or_staff on public.profile_photos;
create policy profile_photos_select_self_or_staff
on public.profile_photos for select to authenticated
using (user_id = (select auth.uid()) or public.current_app_role() in ('admin', 'manager', 'expert'));

drop policy if exists profile_photos_insert_self on public.profile_photos;
create policy profile_photos_insert_self
on public.profile_photos for insert to authenticated
with check (user_id = (select auth.uid()) and driver_id is not distinct from public.current_driver_id());

drop policy if exists profile_photos_update_self on public.profile_photos;
create policy profile_photos_update_self
on public.profile_photos for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and driver_id is not distinct from public.current_driver_id());

drop policy if exists profile_photos_delete_self on public.profile_photos;
create policy profile_photos_delete_self
on public.profile_photos for delete to authenticated
using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-avatars', 'driver-avatars', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = false, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists driver_avatars_read_self_or_staff on storage.objects;
create policy driver_avatars_read_self_or_staff
on storage.objects for select to authenticated
using (bucket_id = 'driver-avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.current_app_role() in ('admin', 'manager', 'expert')));

drop policy if exists driver_avatars_upload_self on storage.objects;
create policy driver_avatars_upload_self
on storage.objects for insert to authenticated
with check (bucket_id = 'driver-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists driver_avatars_update_self on storage.objects;
create policy driver_avatars_update_self
on storage.objects for update to authenticated
using (bucket_id = 'driver-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'driver-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists driver_avatars_delete_self on storage.objects;
create policy driver_avatars_delete_self
on storage.objects for delete to authenticated
using (bucket_id = 'driver-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create index if not exists profile_photos_driver_id_idx on public.profile_photos(driver_id);
