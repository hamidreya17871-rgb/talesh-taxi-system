create policy administrative_affairs_manage_drivers on public.drivers for all to authenticated
using (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_administrative_affairs))
with check (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_administrative_affairs));

create policy administrative_affairs_manage_vehicles on public.vehicles for all to authenticated
using (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_administrative_affairs))
with check (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_administrative_affairs));

create policy administrative_affairs_read_leave_requests on public.leave_requests for select to authenticated
using (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_administrative_affairs));

create policy administrative_affairs_review_leave_requests on public.leave_requests for update to authenticated
using (status = 'pending' and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_administrative_affairs))
with check (status in ('approved','rejected') and reviewed_by = auth.uid() and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_administrative_affairs));

create policy archivist_read_archive_documents on public.archive_documents for select to authenticated
using (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist));
create policy archivist_insert_archive_documents on public.archive_documents for insert to authenticated
with check (uploaded_by = auth.uid() and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist));
create policy archivist_update_archive_documents on public.archive_documents for update to authenticated
using (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist))
with check (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist));

create policy archivist_read_archive_files on storage.objects for select to authenticated
using (bucket_id = 'archive-documents' and (storage.foldername(name))[1] = any(array['driver','vehicle','ownership_transfer','inspection','committee','other'])
and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist));
create policy archivist_upload_archive_files on storage.objects for insert to authenticated
with check (bucket_id = 'archive-documents' and (storage.foldername(name))[1] = any(array['driver','vehicle','ownership_transfer','inspection','committee','other'])
and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist));

create policy archivist_read_drivers_for_archive on public.drivers for select to authenticated
using (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist));
create policy archivist_read_vehicles_for_archive on public.vehicles for select to authenticated
using (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_archivist));

alter policy staff_select_letters on public.letters using (
 current_app_role() = 'manager' or (deleted_at is null and current_app_role() = 'expert' and exists (
 select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))))
);
alter policy staff_insert_letters on public.letters with check (
 created_by = auth.uid() and (current_app_role() = 'manager' or (current_app_role() = 'expert' and exists (
 select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false))))))
);
alter policy staff_update_letters on public.letters using (
 current_app_role() = 'manager' or (deleted_at is null and current_app_role() = 'expert' and exists (
 select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))))
) with check (
 current_app_role() = 'manager' or (deleted_at is null and current_app_role() = 'expert' and exists (
 select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))))
);
create policy legal_specialty_read_active_letters on public.letters for select to authenticated
using (deleted_at is null and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_legal_expert));

alter policy staff_select_letter_referrals on public.letter_referrals using (
 current_app_role() = 'manager' or (exists (select 1 from public.letters l where l.id = letter_referrals.letter_id and l.deleted_at is null)
 and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))))
);
alter policy staff_insert_letter_referrals on public.letter_referrals with check (
 created_by = auth.uid() and private.is_active_staff_user(referred_to) and exists (select 1 from public.letters l where l.id = letter_referrals.letter_id and l.deleted_at is null)
 and (current_app_role() = 'manager' or (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.approval_status = 'approved'
 and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false))))))
);
alter policy letter_referrals_recipient_complete on public.letter_referrals using (
 status = 'pending' and current_app_role() in ('manager','expert') and (referred_to = auth.uid() or current_app_role() = 'manager')
 and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_legal_expert and not p.is_secretariat_expert)
) with check (
 status = 'done' and completed_by = auth.uid() and completed_at is not null and current_app_role() in ('manager','expert')
 and (referred_to = auth.uid() or current_app_role() = 'manager')
 and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_legal_expert and not p.is_secretariat_expert)
);
create policy legal_specialty_read_letter_referrals on public.letter_referrals for select to authenticated
using (exists (select 1 from public.letters l where l.id = letter_referrals.letter_id and l.deleted_at is null)
and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_legal_expert));
