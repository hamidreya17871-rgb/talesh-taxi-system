alter table public.line_violation_reports
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id),
  add column if not exists deletion_note text;

create or replace function public.admin_soft_delete_violation_case(p_report_id uuid, p_reason text default null)
returns boolean language plpgsql security definer
set search_path = public, private, pg_temp
as $$
begin
  if not public.is_system_admin() then
    raise exception 'فقط مدیرکل سامانه مجاز به حذف پرونده است' using errcode = '42501';
  end if;
  update public.line_violation_reports
     set deleted_at = now(), deleted_by = auth.uid(),
         deletion_note = nullif(left(trim(coalesce(p_reason,'')),1000),'')
   where id = p_report_id and deleted_at is null;
  return found;
end;
$$;

create or replace function public.admin_restore_violation_case(p_report_id uuid)
returns boolean language plpgsql security definer
set search_path = public, private, pg_temp
as $$
begin
  if not public.is_system_admin() then
    raise exception 'فقط مدیرکل سامانه مجاز به بازیابی پرونده است' using errcode = '42501';
  end if;
  update public.line_violation_reports
     set deleted_at = null, deleted_by = null, deletion_note = null
   where id = p_report_id and deleted_at is not null;
  return found;
end;
$$;

revoke all on function public.admin_soft_delete_violation_case(uuid,text) from public, anon;
revoke all on function public.admin_restore_violation_case(uuid) from public, anon;
grant execute on function public.admin_soft_delete_violation_case(uuid,text) to authenticated;
grant execute on function public.admin_restore_violation_case(uuid) to authenticated;
