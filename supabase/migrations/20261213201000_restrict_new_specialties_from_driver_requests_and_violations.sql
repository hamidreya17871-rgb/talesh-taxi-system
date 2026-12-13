alter policy driver_requests_staff_select on public.driver_requests
using (current_app_role() = 'manager' or (deleted_at is null and current_app_role() = 'expert' and exists (
 select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))
)));
alter policy driver_requests_staff_update on public.driver_requests
using (deleted_at is null and status in ('pending','in_review') and (current_app_role() = 'manager' or (current_app_role() = 'expert' and exists (
 select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))
))))
with check (deleted_at is null and (current_app_role() = 'manager' or (current_app_role() = 'expert' and exists (
 select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))
))) and ((status = 'in_review' and responded_by is null and responded_at is null) or (status in ('answered','rejected') and responded_by = auth.uid() and responded_at is not null and response is not null)));

alter policy staff_select_violations on public.violations
using (current_app_role() = 'manager' or (current_app_role() = 'expert' and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and (coalesce(p.is_disciplinary_committee,false) or coalesce(p.is_administrative_affairs,false) or coalesce(p.is_archivist,false) or coalesce(p.is_legal_expert,false)))));
alter policy staff_insert_violations on public.violations
with check (current_app_role() = 'manager' or (current_app_role() = 'expert' and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and (coalesce(p.is_disciplinary_committee,false) or coalesce(p.is_administrative_affairs,false) or coalesce(p.is_archivist,false) or coalesce(p.is_legal_expert,false)))));
alter policy staff_update_violations on public.violations
using (current_app_role() = 'manager' or (current_app_role() = 'expert' and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and (coalesce(p.is_disciplinary_committee,false) or coalesce(p.is_administrative_affairs,false) or coalesce(p.is_archivist,false) or coalesce(p.is_legal_expert,false)))))
with check (current_app_role() = 'manager' or (current_app_role() = 'expert' and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and (coalesce(p.is_disciplinary_committee,false) or coalesce(p.is_administrative_affairs,false) or coalesce(p.is_archivist,false) or coalesce(p.is_legal_expert,false)))));
alter policy staff_delete_violations on public.violations
using (current_app_role() = 'manager' or (current_app_role() = 'expert' and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and (coalesce(p.is_disciplinary_committee,false) or coalesce(p.is_administrative_affairs,false) or coalesce(p.is_archivist,false) or coalesce(p.is_legal_expert,false)))));
