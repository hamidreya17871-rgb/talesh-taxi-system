-- Letter deletion is exclusively a system-admin operation.
CREATE OR REPLACE FUNCTION public.archive_letter_to_recycle_bin(p_letter_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501';
  END IF;

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.user_id = v_actor AND p.is_active AND p.approval_status = 'approved';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'حذف نامه در هر مرحله فقط برای مدیرکل سامانه مجاز است.' USING ERRCODE='42501';
  END IF;

  UPDATE public.letters
     SET deleted_at = now(), deleted_by = v_actor, updated_at = now()
   WHERE id = p_letter_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه فعال پیدا نشد یا قبلاً حذف شده است.' USING ERRCODE='P0002';
  END IF;
END;
$function$;

-- Permanent deletion is also restricted to the approved system administrator.
CREATE OR REPLACE FUNCTION public.permanently_delete_archived_letter(p_letter_id uuid, p_actor_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'حذف دائمی نامه فقط برای مدیرکل سامانه مجاز است.' USING ERRCODE = '42501';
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

-- Only the manager may sign. Only the designated secretariat expert may
-- register dispatch or attach a dispatch receipt.
CREATE OR REPLACE FUNCTION public.require_actual_manager_for_outgoing_letter()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_actor_role text;
  v_is_secretariat_expert boolean := false;
  v_signature_data text;
  v_manager_signature_change boolean;
  v_manager_dispatch_change boolean;
  v_dispatch_registration boolean;
BEGIN
  IF TG_OP <> 'UPDATE' OR NEW.direction <> 'outgoing' THEN
    RETURN NEW;
  END IF;

  v_manager_signature_change :=
    NEW.manager_signed_by IS DISTINCT FROM OLD.manager_signed_by
    OR NEW.manager_signed_at IS DISTINCT FROM OLD.manager_signed_at
    OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'امضا شده');

  v_manager_dispatch_change :=
    NEW.manager_order_note IS DISTINCT FROM OLD.manager_order_note
    OR NEW.sent_at IS DISTINCT FROM OLD.sent_at
    OR NEW.sent_method IS DISTINCT FROM OLD.sent_method
    OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('صادر شده', 'در انتظار پاسخ', 'مختومه'));

  v_dispatch_registration :=
    NEW.sent_at IS DISTINCT FROM OLD.sent_at
    OR NEW.sent_method IS DISTINCT FROM OLD.sent_method
    OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'صادر شده');

  IF NOT v_manager_signature_change AND NOT v_manager_dispatch_change THEN
    RETURN NEW;
  END IF;

  SELECT p.role, p.signature_data_url, COALESCE(p.is_secretariat_expert, false)
    INTO v_actor_role, v_signature_data, v_is_secretariat_expert
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'حساب کاربری فعال و تأییدشده برای این عملیات یافت نشد.'
      USING ERRCODE = '42501';
  END IF;

  IF v_manager_signature_change AND v_actor_role IS DISTINCT FROM 'manager' THEN
    RAISE EXCEPTION 'امضای نامه فقط توسط حساب فعال مدیر سازمان مجاز است.'
      USING ERRCODE = '42501';
  END IF;

  IF v_manager_signature_change AND (v_signature_data IS NULL OR length(v_signature_data) = 0) THEN
    RAISE EXCEPTION 'برای امضای نامه، ابتدا امضای معتبر مدیر سازمان در حساب کاربری ثبت شود.'
      USING ERRCODE = '23514';
  END IF;

  IF v_dispatch_registration THEN
    IF v_actor_role IS DISTINCT FROM 'expert' OR NOT v_is_secretariat_expert THEN
      RAISE EXCEPTION 'ثبت ابلاغ نامه فقط توسط کارشناس دبیرخانه مجاز است.'
        USING ERRCODE = '42501';
    END IF;
    IF OLD.status IS DISTINCT FROM 'امضا شده'
       OR NEW.status IS DISTINCT FROM 'صادر شده'
       OR OLD.manager_signed_at IS NULL
       OR OLD.manager_signed_by IS NULL
       OR NEW.manager_signed_at IS DISTINCT FROM OLD.manager_signed_at
       OR NEW.manager_signed_by IS DISTINCT FROM OLD.manager_signed_by
       OR NEW.manager_order_note IS DISTINCT FROM OLD.manager_order_note
       OR NEW.sent_at IS NULL
       OR NULLIF(btrim(NEW.sent_method), '') IS NULL THEN
      RAISE EXCEPTION 'ابلاغ فقط برای نامه امضاشده مدیر و با ثبت تاریخ و روش ابلاغ امکان‌پذیر است.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_manager_dispatch_change AND v_actor_role NOT IN ('manager', 'admin') THEN
    RAISE EXCEPTION 'این تغییر در گردش نامه فقط برای مدیر سازمان یا مدیرکل سامانه مجاز است.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_outgoing_letter_workflow()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_role text := public.current_app_role();
  v_is_secretariat_expert boolean := EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND p.role = 'expert'
      AND p.is_secretariat_expert = true
  );
  v_content_changed boolean;
  v_receipt_only_change boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.direction <> 'outgoing' THEN RETURN NEW; END IF;
    IF NEW.status <> 'ثبت شده'
       OR NEW.expert_reviewed_by IS NOT NULL OR NEW.expert_reviewed_at IS NOT NULL
       OR NEW.manager_signed_by IS NOT NULL OR NEW.manager_signed_at IS NOT NULL
       OR NEW.manager_order_note IS NOT NULL
       OR NEW.sent_at IS NOT NULL OR NEW.sent_method IS NOT NULL
       OR NEW.delivery_receipt_path IS NOT NULL THEN
      RAISE EXCEPTION 'New outgoing letters must start as unapproved drafts without approval or dispatch metadata';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.direction IS DISTINCT FROM OLD.direction THEN
    RAISE EXCEPTION 'Letter direction is immutable after registration';
  END IF;
  IF NEW.direction <> 'outgoing' THEN RETURN NEW; END IF;

  v_content_changed :=
    NEW.subject IS DISTINCT FROM OLD.subject
    OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.correspondent IS DISTINCT FROM OLD.correspondent
    OR NEW.letter_date IS DISTINCT FROM OLD.letter_date
    OR NEW.attachment_path IS DISTINCT FROM OLD.attachment_path
    OR NEW.letter_no IS DISTINCT FROM OLD.letter_no;

  IF (OLD.manager_signed_at IS NOT NULL OR OLD.status IN ('امضا شده', 'صادر شده', 'مختومه'))
     AND v_content_changed THEN
    RAISE EXCEPTION 'Signed outgoing letters are immutable; create a corrected version instead';
  END IF;

  IF OLD.expert_reviewed_by IS NOT NULL
     AND (NEW.expert_reviewed_by IS DISTINCT FROM OLD.expert_reviewed_by
       OR NEW.expert_reviewed_at IS DISTINCT FROM OLD.expert_reviewed_at) THEN
    RAISE EXCEPTION 'Expert review provenance cannot be changed once recorded';
  END IF;

  IF OLD.manager_signed_at IS NOT NULL
     AND (NEW.manager_signed_by IS DISTINCT FROM OLD.manager_signed_by
       OR NEW.manager_signed_at IS DISTINCT FROM OLD.manager_signed_at
       OR NEW.manager_order_note IS DISTINCT FROM OLD.manager_order_note) THEN
    RAISE EXCEPTION 'Manager approval provenance cannot be changed once recorded';
  END IF;

  IF NEW.expert_reviewed_by IS DISTINCT FROM OLD.expert_reviewed_by
     OR NEW.expert_reviewed_at IS DISTINCT FROM OLD.expert_reviewed_at THEN
    IF v_role <> 'expert'
       OR NEW.expert_reviewed_by IS DISTINCT FROM auth.uid()
       OR NEW.expert_reviewed_at IS NULL
       OR NEW.status <> 'در انتظار تأیید مدیر'
       OR OLD.status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا') THEN
      RAISE EXCEPTION 'Expert review must be recorded by the authenticated expert when submitting the letter to the manager';
    END IF;
  END IF;

  IF NEW.manager_signed_by IS DISTINCT FROM OLD.manager_signed_by
     OR NEW.manager_signed_at IS DISTINCT FROM OLD.manager_signed_at
     OR NEW.manager_order_note IS DISTINCT FROM OLD.manager_order_note THEN
    IF v_role <> 'manager'
       OR NEW.manager_signed_by IS DISTINCT FROM auth.uid()
       OR NEW.manager_signed_at IS NULL
       OR NULLIF(btrim(NEW.manager_order_note), '') IS NULL
       OR NEW.status <> 'امضا شده'
       OR OLD.status <> 'در انتظار تأیید مدیر' THEN
      RAISE EXCEPTION 'Manager signature requires an authenticated manager order and approval transition';
    END IF;
  END IF;

  v_receipt_only_change :=
    NEW.delivery_receipt_path IS DISTINCT FROM OLD.delivery_receipt_path
    AND NEW.sent_at IS NOT DISTINCT FROM OLD.sent_at
    AND NEW.sent_method IS NOT DISTINCT FROM OLD.sent_method;

  IF NEW.sent_at IS DISTINCT FROM OLD.sent_at
     OR NEW.sent_method IS DISTINCT FROM OLD.sent_method THEN
    IF v_role <> 'expert' OR NOT v_is_secretariat_expert
       OR NEW.status <> 'صادر شده'
       OR OLD.status <> 'امضا شده'
       OR NEW.sent_at IS NULL
       OR NULLIF(btrim(NEW.sent_method), '') IS NULL THEN
      RAISE EXCEPTION 'Dispatch details can only be recorded by the secretariat expert for a manager-signed letter';
    END IF;
  ELSIF v_receipt_only_change THEN
    IF v_role <> 'expert' OR NOT v_is_secretariat_expert
       OR NEW.status <> 'صادر شده' OR OLD.status <> 'صادر شده'
       OR NEW.delivery_receipt_path IS NULL THEN
      RAISE EXCEPTION 'A delivery receipt can only be attached to an issued letter by the secretariat expert';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'در حال بررسی' THEN
      IF v_role NOT IN ('manager', 'expert')
         OR OLD.status NOT IN ('ثبت شده', 'در انتظار بررسی کارشناس', 'ارجاع شده') THEN
        RAISE EXCEPTION 'Invalid transition to review';
      END IF;
    ELSIF NEW.status = 'در انتظار بررسی کارشناس' THEN
      IF v_role NOT IN ('manager', 'expert')
         OR OLD.status NOT IN ('ثبت شده', 'در حال بررسی', 'ارجاع شده') THEN
        RAISE EXCEPTION 'Invalid transition to expert review';
      END IF;
    ELSIF NEW.status = 'در انتظار تأیید مدیر' THEN
      IF v_role <> 'expert'
         OR OLD.status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا')
         OR NEW.expert_reviewed_by IS DISTINCT FROM auth.uid()
         OR NEW.expert_reviewed_at IS NULL THEN
        RAISE EXCEPTION 'Only an expert can submit a reviewed letter to the manager';
      END IF;
    ELSIF NEW.status = 'امضا شده' THEN
      IF v_role <> 'manager'
         OR OLD.status <> 'در انتظار تأیید مدیر'
         OR NEW.manager_signed_by IS DISTINCT FROM auth.uid()
         OR NEW.manager_signed_at IS NULL
         OR NULLIF(btrim(NEW.manager_order_note), '') IS NULL THEN
        RAISE EXCEPTION 'Only the manager can sign a reviewed outgoing letter with an order note';
      END IF;
    ELSIF NEW.status = 'صادر شده' THEN
      IF v_role <> 'expert' OR NOT v_is_secretariat_expert
         OR OLD.status <> 'امضا شده'
         OR NEW.sent_at IS NULL
         OR NULLIF(btrim(NEW.sent_method), '') IS NULL THEN
        RAISE EXCEPTION 'Only the secretariat expert can register dispatch of a signed outgoing letter';
      END IF;
    ELSIF NEW.status = 'در انتظار پاسخ' THEN
      IF v_role <> 'manager' OR OLD.status <> 'صادر شده' THEN
        RAISE EXCEPTION 'Only a manager can mark an issued letter as awaiting response';
      END IF;
    ELSIF NEW.status = 'مختومه' THEN
      IF v_role <> 'manager' OR OLD.status NOT IN ('صادر شده', 'در انتظار پاسخ') THEN
        RAISE EXCEPTION 'Only a manager can close an issued outgoing letter';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unsupported outgoing letter status transition';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- The permanent-delete RPC is invoked only by the authenticated Edge Function
-- using the service role. Prevent callers from spoofing p_actor_id directly.
REVOKE ALL ON FUNCTION public.permanently_delete_archived_letter(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.permanently_delete_archived_letter(uuid, uuid) TO service_role;
