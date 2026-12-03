-- Applied to the production Supabase project as migration
-- 20261203145135_system_admin_secretariat_read_only_access.
-- System admin may view Secretariat letters and their linked files, but may not mutate them.
-- Additive security changes only; no rows or stored files are modified.

DROP POLICY IF EXISTS system_admin_read_only_letters_insert ON public.letters;
CREATE POLICY system_admin_read_only_letters_insert ON public.letters AS RESTRICTIVE
FOR INSERT TO authenticated WITH CHECK (
  NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

DROP POLICY IF EXISTS system_admin_read_only_letters_update ON public.letters;
CREATE POLICY system_admin_read_only_letters_update ON public.letters AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (NOT EXISTS (SELECT 1 FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
    AND p.is_active AND p.approval_status = 'approved'))
WITH CHECK (NOT EXISTS (SELECT 1 FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
    AND p.is_active AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS system_admin_read_only_letters_delete ON public.letters;
CREATE POLICY system_admin_read_only_letters_delete ON public.letters AS RESTRICTIVE
FOR DELETE TO authenticated USING (
  NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

DROP POLICY IF EXISTS system_admin_read_only_referrals_insert ON public.letter_referrals;
CREATE POLICY system_admin_read_only_referrals_insert ON public.letter_referrals AS RESTRICTIVE
FOR INSERT TO authenticated WITH CHECK (
  NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

DROP POLICY IF EXISTS system_admin_read_only_referrals_update ON public.letter_referrals;
CREATE POLICY system_admin_read_only_referrals_update ON public.letter_referrals AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (NOT EXISTS (SELECT 1 FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
    AND p.is_active AND p.approval_status = 'approved'))
WITH CHECK (NOT EXISTS (SELECT 1 FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
    AND p.is_active AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS system_admin_read_only_referrals_delete ON public.letter_referrals;
CREATE POLICY system_admin_read_only_referrals_delete ON public.letter_referrals AS RESTRICTIVE
FOR DELETE TO authenticated USING (
  NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

DROP POLICY IF EXISTS system_admin_read_only_attachments_insert ON public.letter_attachments;
CREATE POLICY system_admin_read_only_attachments_insert ON public.letter_attachments AS RESTRICTIVE
FOR INSERT TO authenticated WITH CHECK (
  NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

DROP POLICY IF EXISTS system_admin_read_only_attachments_update ON public.letter_attachments;
CREATE POLICY system_admin_read_only_attachments_update ON public.letter_attachments AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (NOT EXISTS (SELECT 1 FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
    AND p.is_active AND p.approval_status = 'approved'))
WITH CHECK (NOT EXISTS (SELECT 1 FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
    AND p.is_active AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS system_admin_read_only_attachments_delete ON public.letter_attachments;
CREATE POLICY system_admin_read_only_attachments_delete ON public.letter_attachments AS RESTRICTIVE
FOR DELETE TO authenticated USING (
  NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

-- Limit the system admin's archive bucket reads to objects referenced by a letter.
DROP POLICY IF EXISTS system_admin_letter_files_only ON storage.objects;
CREATE POLICY system_admin_letter_files_only ON storage.objects AS RESTRICTIVE
FOR SELECT TO authenticated USING (
  NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
  OR bucket_id <> 'archive-documents'
  OR EXISTS (
    SELECT 1 FROM public.letters l
    WHERE l.attachment_path = objects.name
       OR l.delivery_receipt_path = objects.name
       OR EXISTS (SELECT 1 FROM public.letter_attachments a
         WHERE a.letter_id = l.id AND a.storage_path = objects.name)
  )
);

DROP POLICY IF EXISTS system_admin_read_only_archive_upload ON storage.objects;
CREATE POLICY system_admin_read_only_archive_upload ON storage.objects AS RESTRICTIVE
FOR INSERT TO authenticated WITH CHECK (
  bucket_id <> 'archive-documents'
  OR NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

DROP POLICY IF EXISTS system_admin_read_only_archive_update ON storage.objects;
CREATE POLICY system_admin_read_only_archive_update ON storage.objects AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (bucket_id <> 'archive-documents' OR NOT EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid())
    AND p.role = 'admin' AND p.is_active AND p.approval_status = 'approved'))
WITH CHECK (bucket_id <> 'archive-documents' OR NOT EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid())
    AND p.role = 'admin' AND p.is_active AND p.approval_status = 'approved'));

DROP POLICY IF EXISTS system_admin_read_only_archive_delete ON storage.objects;
CREATE POLICY system_admin_read_only_archive_delete ON storage.objects AS RESTRICTIVE
FOR DELETE TO authenticated USING (
  bucket_id <> 'archive-documents'
  OR NOT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved')
);

-- Defense in depth: also block writes made through privileged database functions.
CREATE OR REPLACE FUNCTION private.prevent_system_admin_secretariat_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'مدیرکل سامانه در دبیرخانه فقط مجوز مشاهده دارد.'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.prevent_system_admin_secretariat_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS system_admin_read_only_letters ON public.letters;
CREATE TRIGGER system_admin_read_only_letters BEFORE INSERT OR UPDATE OR DELETE
ON public.letters FOR EACH ROW EXECUTE FUNCTION private.prevent_system_admin_secretariat_write();

DROP TRIGGER IF EXISTS system_admin_read_only_referrals ON public.letter_referrals;
CREATE TRIGGER system_admin_read_only_referrals BEFORE INSERT OR UPDATE OR DELETE
ON public.letter_referrals FOR EACH ROW EXECUTE FUNCTION private.prevent_system_admin_secretariat_write();

DROP TRIGGER IF EXISTS system_admin_read_only_attachments ON public.letter_attachments;
CREATE TRIGGER system_admin_read_only_attachments BEFORE INSERT OR UPDATE OR DELETE
ON public.letter_attachments FOR EACH ROW EXECUTE FUNCTION private.prevent_system_admin_secretariat_write();

-- Permanent deletion remains exclusive to the organization manager.
CREATE OR REPLACE FUNCTION public.permanently_delete_archived_letter(p_letter_id uuid, p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := p_actor_id;
  v_letter public.letters%ROWTYPE;
  v_role text;
  v_paths text[];
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;
  SELECT p.role INTO v_role FROM public.profiles p
  WHERE p.user_id = v_actor AND p.is_active = true AND p.approval_status = 'approved';
  IF v_role IS DISTINCT FROM 'manager' THEN
    RAISE EXCEPTION 'حذف دائمی فقط برای مدیر سازمان مجاز است.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_letter FROM public.letters
  WHERE id = p_letter_id AND deleted_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه در سطل بازیافت پیدا نشد.' USING ERRCODE = 'P0002';
  END IF;
  SELECT COALESCE(array_agg(path) FILTER (WHERE path IS NOT NULL AND btrim(path) <> ''), ARRAY[]::text[])
  INTO v_paths FROM (
    SELECT v_letter.attachment_path AS path
    UNION ALL SELECT v_letter.delivery_receipt_path
    UNION ALL SELECT a.storage_path FROM public.letter_attachments a WHERE a.letter_id = p_letter_id
  ) AS stored_files;
  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('app.allow_archived_letter_delete', 'on', true);
  DELETE FROM public.letters WHERE id = p_letter_id;
  RETURN jsonb_build_object('letter_no', v_letter.letter_no, 'subject', v_letter.subject, 'storage_paths', to_jsonb(v_paths));
END;
$function$;
