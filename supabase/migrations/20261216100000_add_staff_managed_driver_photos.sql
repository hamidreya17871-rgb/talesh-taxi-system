create table if not exists public.driver_photos (
  driver_id uuid primary key references public.drivers(id) on delete cascade,
  storage_path text not null unique,
  uploaded_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table public.driver_photos enable row level security;
grant select, insert, update, delete on public.driver_photos to authenticated;

drop policy if exists driver_photos_staff_select on public.driver_photos;
create policy driver_photos_staff_select on public.driver_photos
for select to authenticated using (
  current_app_role() in ('admin','manager')
  or (current_app_role() = 'expert' and exists (
    select 1 from public.profiles p where p.user_id = auth.uid()
      and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
  ))
);

drop policy if exists driver_photos_staff_insert on public.driver_photos;
create policy driver_photos_staff_insert on public.driver_photos
for insert to authenticated with check (
  uploaded_by = auth.uid() and (
    current_app_role() in ('admin','manager')
    or (current_app_role() = 'expert' and exists (
      select 1 from public.profiles p where p.user_id = auth.uid()
        and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
    ))
  )
);

drop policy if exists driver_photos_staff_update on public.driver_photos;
create policy driver_photos_staff_update on public.driver_photos
for update to authenticated using (
  current_app_role() in ('admin','manager')
  or (current_app_role() = 'expert' and exists (
    select 1 from public.profiles p where p.user_id = auth.uid()
      and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
  ))
) with check (
  uploaded_by = auth.uid() and (
    current_app_role() in ('admin','manager')
    or (current_app_role() = 'expert' and exists (
      select 1 from public.profiles p where p.user_id = auth.uid()
        and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
    ))
  )
);

drop policy if exists driver_photos_staff_delete on public.driver_photos;
create policy driver_photos_staff_delete on public.driver_photos
for delete to authenticated using (
  current_app_role() in ('admin','manager')
  or (current_app_role() = 'expert' and exists (
    select 1 from public.profiles p where p.user_id = auth.uid()
      and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
  ))
);

drop policy if exists staff_upload_driver_avatars on storage.objects;
create policy staff_upload_driver_avatars on storage.objects
for insert to authenticated with check (
  bucket_id = 'driver-avatars'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (
    current_app_role() in ('admin','manager')
    or (current_app_role() = 'expert' and exists (
      select 1 from public.profiles p where p.user_id = auth.uid()
        and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
    ))
  )
);

drop policy if exists staff_delete_driver_avatars on storage.objects;
create policy staff_delete_driver_avatars on storage.objects
for delete to authenticated using (
  bucket_id = 'driver-avatars'
  and (
    current_app_role() in ('admin','manager')
    or (current_app_role() = 'expert' and exists (
      select 1 from public.profiles p where p.user_id = auth.uid()
        and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
    ))
  )
);
