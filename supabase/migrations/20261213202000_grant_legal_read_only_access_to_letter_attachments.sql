alter policy letter_attachments_staff_select on public.letter_attachments
using (current_app_role() = 'manager' or (current_app_role() = 'expert'
and exists (select 1 from public.letters l where l.id = letter_attachments.letter_id and l.deleted_at is null)
and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.is_active and p.approval_status = 'approved'
and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))));

alter policy letter_attachments_staff_insert on public.letter_attachments
with check (created_by = auth.uid() and exists (select 1 from public.letters l where l.id = letter_attachments.letter_id and l.deleted_at is null)
and (current_app_role() = 'manager' or (current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid()
and p.is_active and p.approval_status = 'approved' and (p.is_secretariat_expert or (not coalesce(p.is_disciplinary_committee,false) and not coalesce(p.is_administrative_affairs,false) and not coalesce(p.is_archivist,false) and not coalesce(p.is_legal_expert,false)))))));

create policy legal_specialty_read_letter_attachments on public.letter_attachments for select to authenticated
using (exists (select 1 from public.letters l where l.id = letter_attachments.letter_id and l.deleted_at is null)
and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid()
and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_legal_expert));

create policy legal_specialty_read_letter_attachment_files on storage.objects for select to authenticated
using (bucket_id = 'archive-documents' and (storage.foldername(name))[1] = 'letters'
and exists (select 1 from public.letters l where l.id::text = (storage.foldername(objects.name))[2] and l.deleted_at is null)
and current_app_role() = 'expert' and exists (select 1 from public.profiles p where p.user_id = auth.uid()
and p.role = 'expert' and p.is_active and p.approval_status = 'approved' and p.is_legal_expert));
