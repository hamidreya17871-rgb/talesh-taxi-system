CREATE OR REPLACE FUNCTION public.submit_outgoing_letter_to_manager(p_letter_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor_role text;
  v_is_secretariat boolean;
  v_is_committee boolean;
  v_letter public.letters%ROWTYPE;
  v_manager_id uuid;
  v_manager_count integer;
  v_referral_id uuid;
  v_existing_target uuid;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee
    INTO v_actor_role, v_is_secretariat, v_is_committee
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF NOT FOUND OR v_actor_role <> 'expert'
     OR NOT COALESCE(v_is_secretariat, false)
     OR COALESCE(v_is_committee, false) THEN
    RAISE EXCEPTION 'فقط کارشناس فعال دبیرخانه مجاز به ارجاع نامه برای امضای مدیر است.'
      USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_manager_count
  FROM public.profiles p
  WHERE p.role = 'manager'
    AND p.is_active = true
    AND p.approval_status = 'approved'
    AND p.signature_data_url IS NOT NULL
    AND length(p.signature_data_url) > 0;

  IF v_manager_count <> 1 THEN
    RAISE EXCEPTION 'برای ادامه گردش باید دقیقاً یک مدیر فعال با امضای ثبت‌شده وجود داشته باشد.'
      USING ERRCODE = '23514';
  END IF;

  SELECT p.user_id INTO v_manager_id
  FROM public.profiles p
  WHERE p.role = 'manager'
    AND p.is_active = true
    AND p.approval_status = 'approved'
    AND p.signature_data_url IS NOT NULL
    AND length(p.signature_data_url) > 0
  ORDER BY p.created_at ASC
  LIMIT 1;

  SELECT l.* INTO v_letter
  FROM public.letters l
  WHERE l.id = p_letter_id AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR v_letter.direction <> 'outgoing' THEN
    RAISE EXCEPTION 'نامه خروجی فعال پیدا نشد.' USING ERRCODE = '23514';
  END IF;

  IF v_letter.status IN ('امضا شده', 'صادر شده', 'در انتظار پاسخ', 'مختومه') THEN
    RAISE EXCEPTION 'این نامه قبلاً امضاء یا صادر شده و امکان ارجاع مجدد ندارد.'
      USING ERRCODE = '23514';
  END IF;

  IF v_letter.expert_reviewed_at IS NOT NULL THEN
    IF v_letter.status <> 'در انتظار تأیید مدیر' THEN
      RAISE EXCEPTION 'وضعیت نامه با سابقه بررسی کارشناسی سازگار نیست؛ پرونده باید توسط مدیر سامانه بررسی شود.'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    IF v_letter.status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا') THEN
      RAISE EXCEPTION 'وضعیت فعلی نامه برای ارجاع به مدیر معتبر نیست.'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.letters
    SET status = 'در انتظار تأیید مدیر',
        expert_reviewed_by = auth.uid(),
        expert_reviewed_at = v_now
    WHERE id = p_letter_id;
  END IF;

  SELECT r.id, r.referred_to
    INTO v_referral_id, v_existing_target
  FROM public.letter_referrals r
  WHERE r.letter_id = p_letter_id
    AND r.action = 'signature'
    AND r.status = 'pending'
  ORDER BY r.created_at DESC
  LIMIT 1;

  IF v_referral_id IS NOT NULL THEN
    IF v_existing_target <> v_manager_id THEN
      RAISE EXCEPTION 'برای این نامه ارجاع امضای فعال دیگری وجود دارد؛ ابتدا همان ارجاع تعیین تکلیف شود.'
        USING ERRCODE = '23514';
    END IF;
    RETURN v_referral_id;
  END IF;

  INSERT INTO public.letter_referrals
    (letter_id, referred_to, action, note, created_by)
  VALUES
    (p_letter_id, v_manager_id, 'signature',
     'بررسی کارشناسی ثبت شد؛ جهت تأیید و امضای نهایی مدیر سازمان ارجاع شد.', auth.uid())
  RETURNING id INTO v_referral_id;

  RETURN v_referral_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_outgoing_letter_to_manager(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_outgoing_letter_to_manager(uuid) TO authenticated;
