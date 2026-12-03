-- Allow a line inspector to remove only their own unreviewed submitted report
-- from their active list. The report remains in the database for audit/history.
create policy line_inspector_soft_remove_own_unreviewed_report
on public.line_violation_reports
for update
to authenticated
using (
  reporter_user_id = auth.uid()
  and reporter_driver_id = public.current_driver_id()
  and status = 'ارسال‌شده'
  and exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid()
      and p.role = 'driver'
      and p.is_active
      and p.approval_status = 'approved'
      and p.is_line_inspector
  )
)
with check (
  reporter_user_id = auth.uid()
  and reporter_driver_id = public.current_driver_id()
  and status = 'حذف‌شده'
  and reviewed_by = auth.uid()
  and reviewed_at is not null
  and exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid()
      and p.role = 'driver'
      and p.is_active
      and p.approval_status = 'approved'
      and p.is_line_inspector
  )
);
