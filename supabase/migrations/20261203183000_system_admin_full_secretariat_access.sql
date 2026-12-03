-- Restore full manager-equivalent Secretariat permissions for the system administrator.
-- The preceding migration's restrictive policies and trigger are removed; existing data is untouched.
DROP POLICY IF EXISTS system_admin_read_only_letters_insert ON public.letters;
DROP POLICY IF EXISTS system_admin_read_only_letters_update ON public.letters;
DROP POLICY IF EXISTS system_admin_read_only_letters_delete ON public.letters;
DROP POLICY IF EXISTS system_admin_read_only_referrals_insert ON public.letter_referrals;
DROP POLICY IF EXISTS system_admin_read_only_referrals_update ON public.letter_referrals;
DROP POLICY IF EXISTS system_admin_read_only_referrals_delete ON public.letter_referrals;
DROP POLICY IF EXISTS system_admin_read_only_attachments_insert ON public.letter_attachments;
DROP POLICY IF EXISTS system_admin_read_only_attachments_update ON public.letter_attachments;
DROP POLICY IF EXISTS system_admin_read_only_attachments_delete ON public.letter_attachments;
DROP POLICY IF EXISTS system_admin_letter_files_only ON storage.objects;
DROP POLICY IF EXISTS system_admin_read_only_archive_upload ON storage.objects;
DROP POLICY IF EXISTS system_admin_read_only_archive_update ON storage.objects;
DROP POLICY IF EXISTS system_admin_read_only_archive_delete ON storage.objects;

DROP TRIGGER IF EXISTS system_admin_read_only_letters ON public.letters;
DROP TRIGGER IF EXISTS system_admin_read_only_referrals ON public.letter_referrals;
DROP TRIGGER IF EXISTS system_admin_read_only_attachments ON public.letter_attachments;
DROP FUNCTION IF EXISTS private.prevent_system_admin_secretariat_write();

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

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.user_id = v_actor
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF v_role IS DISTINCT FROM 'manager' AND v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'حذف دائمی فقط برای مدیر سازمان یا مدیرکل سامانه مجاز است.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_letter
  FROM public.letters
  WHERE id = p_letter_id
    AND deleted_at IS NOT NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه در سطل بازیافت پیدا نشد.' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(array_agg(path) FILTER (WHERE path IS NOT NULL AND btrim(path) <> ''), ARRAY[]::text[])
  INTO v_paths
  FROM (
    SELECT v_letter.attachment_path AS path
    UNION ALL SELECT v_letter.delivery_receipt_path
    UNION ALL SELECT a.storage_path FROM public.letter_attachments a WHERE a.letter_id = p_letter_id
  ) AS stored_files;

  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('app.allow_archived_letter_delete', 'on', true);
  DELETE FROM public.letters WHERE id = p_letter_id;

  RETURN jsonb_build_object(
    'letter_no', v_letter.letter_no,
    'subject', v_letter.subject,
    'storage_paths', to_jsonb(v_paths)
  );
END;
$function$;
