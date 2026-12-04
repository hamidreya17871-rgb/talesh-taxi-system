-- Repair outgoing letter review -> manager signature routing.
-- Existing letters, referrals, and workflow history are preserved.

CREATE OR REPLACE FUNCTION public.create_letter_referral(
  p_letter_id uuid, p_referred_to uuid, p_action text, p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_referral_id uuid;
  v_actor_role text;
  v_actor_secretariat boolean;
  v_actor_committee boolean;
  v_target_role text;
  v_target_secretariat boolean;
  v_target_committee boolean;
  v_target_signature text;
  v_direction text;
  v_status text;
  v_expert_reviewed_at timestamptz;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee
    INTO v_actor_role, v_actor_secretariat, v_actor_committee
  FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.is_active = true AND p.approval_status = 'approved';

  IF NOT FOUND OR v_actor_role NOT IN ('manager', 'admin', 'expert') OR COALESCE(v_actor_committee, false) THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('review', 'follow-up', 'signature') THEN
    RAISE EXCEPTION 'نوع ارجاع معتبر نیست.' USING ERRCODE = '22023';
  END IF;
  IF p_note IS NOT NULL AND length(p_note) > 2000 THEN
    RAISE EXCEPTION 'توضیح ارجاع بیش از حد مجاز است.' USING ERRCODE = '22023';
  END IF;
  IF p_referred_to IS NULL OR p_referred_to = auth.uid() THEN
    RAISE EXCEPTION 'گیرنده ارجاع را به‌درستی انتخاب کنید.' USING ERRCODE = '23514';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee, p.signature_data_url
    INTO v_target_role, v_target_secretariat, v_target_committee, v_target_signature
  FROM public.profiles p
  WHERE p.user_id = p_referred_to AND p.role IN ('manager', 'expert')
    AND p.is_active = true AND p.approval_status = 'approved';

  IF NOT FOUND OR COALESCE(v_target_committee, false) THEN
    RAISE EXCEPTION 'گیرنده ارجاع فعال و مجاز نیست.' USING ERRCODE = '23514';
  END IF;

  SELECT l.direction, l.status, l.expert_reviewed_at
    INTO v_direction, v_status, v_expert_reviewed_at
  FROM public.letters l
  WHERE l.id = p_letter_id AND l.deleted_at IS NULL
    AND l.status NOT IN ('امضا شده', 'مختومه')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه پیدا نشد، بایگانی شده یا امکان ارجاع ندارد.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing' AND v_status IN ('صادر شده', 'در انتظار پاسخ') AND p_action <> 'follow-up' THEN
    RAISE EXCEPTION 'پس از صدور نامه، فقط ارجاع برای پیگیری مجاز است.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing' AND p_action = 'signature' THEN
    IF v_actor_role <> 'expert' OR NOT COALESCE(v_actor_secretariat, false) OR COALESCE(v_actor_committee, false) THEN
      RAISE EXCEPTION 'فقط کارشناس دبیرخانه می‌تواند نامه را برای امضای مدیر ارسال کند.' USING ERRCODE = '42501';
    END IF;
    IF v_target_role <> 'manager' OR v_target_signature IS NULL OR length(v_target_signature) = 0 THEN
      RAISE EXCEPTION 'مدیر گیرنده باید حساب فعال و امضای ثبت‌شده داشته باشد.' USING ERRCODE = '23514';
    END IF;
    IF v_expert_reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'بررسی کارشناسی این نامه قبلاً ثبت شده است.' USING ERRCODE = '23514';
    END IF;
    IF v_status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا') THEN
      RAISE EXCEPTION 'وضعیت فعلی نامه برای ارسال به مدیر جهت امضاء معتبر نیست.' USING ERRCODE = '23514';
    END IF;
  ELSIF v_direction = 'outgoing' AND p_action = 'review' THEN
    IF v_target_role <> 'expert' OR NOT COALESCE(v_target_secretariat, false) THEN
      RAISE EXCEPTION 'برای بررسی نامه خروجی باید کارشناس فعال دبیرخانه انتخاب شود.' USING ERRCODE = '23514';
    END IF;
    IF v_status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس') THEN
      RAISE EXCEPTION 'وضعیت فعلی نامه برای ارجاع بررسی کارشناسی معتبر نیست.' USING ERRCODE = '23514';
    END IF;
  END IF;

  INSERT INTO public.letter_referrals (letter_id, referred_to, action, note, created_by)
  VALUES (p_letter_id, p_referred_to, p_action, NULLIF(btrim(p_note), ''), auth.uid())
  RETURNING id INTO v_referral_id;

  IF v_direction = 'outgoing' AND p_action = 'signature' THEN
    UPDATE public.letters
    SET status = 'در انتظار تأیید مدیر', expert_reviewed_by = auth.uid(), expert_reviewed_at = v_now
    WHERE id = p_letter_id;
  ELSIF v_direction = 'outgoing' AND p_action = 'review' AND v_status = 'ثبت شده' THEN
    UPDATE public.letters SET status = 'در حال بررسی' WHERE id = p_letter_id;
  ELSIF v_direction <> 'outgoing' THEN
    UPDATE public.letters SET status = 'ارجاع شده' WHERE id = p_letter_id;
  END IF;

  RETURN v_referral_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_letter_referral(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_letter_referral(uuid, uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_letter_referral(p_referral_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_role text;
  v_is_secretariat boolean;
  v_is_committee boolean;
  v_referral public.letter_referrals%ROWTYPE;
  v_direction text;
  v_letter_status text;
  v_manager_id uuid;
  v_manager_count integer;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee
    INTO v_role, v_is_secretariat, v_is_committee
  FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.is_active = true AND p.approval_status = 'approved';

  IF NOT FOUND OR v_role NOT IN ('manager', 'admin', 'expert') OR COALESCE(v_is_committee, false) THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT r.* INTO v_referral
  FROM public.letter_referrals r
  WHERE r.id = p_referral_id AND r.status = 'pending' AND r.referred_to = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ارجاع فعال برای این حساب پیدا نشد یا قبلاً تکمیل شده است.' USING ERRCODE = '23514';
  END IF;

  SELECT l.direction, l.status INTO v_direction, v_letter_status
  FROM public.letters l
  WHERE l.id = v_referral.letter_id AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'پرونده نامه پیدا نشد.' USING ERRCODE = '23514';
  END IF;

  IF v_referral.action = 'signature' AND v_direction = 'outgoing' THEN
    RAISE EXCEPTION 'ارجاع امضاء فقط پس از ثبت امضای واقعی مدیر تکمیل می‌شود.' USING ERRCODE = '23514';
  END IF;

  IF v_referral.action = 'review' AND v_direction = 'outgoing' THEN
    IF v_role <> 'expert' OR NOT COALESCE(v_is_secretariat, false) THEN
      RAISE EXCEPTION 'تکمیل بررسی نامه خروجی فقط توسط کارشناس دبیرخانه مجاز است.' USING ERRCODE = '42501';
    END IF;
    IF v_letter_status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا') THEN
      RAISE EXCEPTION 'وضعیت نامه برای ارسال به مدیر جهت امضاء معتبر نیست.' USING ERRCODE = '23514';
    END IF;

    SELECT count(*) INTO v_manager_count
    FROM public.profiles p
    WHERE p.role = 'manager' AND p.is_active = true AND p.approval_status = 'approved'
      AND p.signature_data_url IS NOT NULL AND length(p.signature_data_url) > 0;

    IF v_manager_count <> 1 THEN
      RAISE EXCEPTION 'برای ادامه گردش، باید دقیقاً یک مدیر فعال با امضای ثبت‌شده وجود داشته باشد.' USING ERRCODE = '23514';
    END IF;

    SELECT p.user_id INTO v_manager_id
    FROM public.profiles p
    WHERE p.role = 'manager' AND p.is_active = true AND p.approval_status = 'approved'
      AND p.signature_data_url IS NOT NULL AND length(p.signature_data_url) > 0
    ORDER BY p.created_at ASC
    LIMIT 1;

    UPDATE public.letters
    SET status = 'در انتظار تأیید مدیر', expert_reviewed_by = auth.uid(), expert_reviewed_at = v_now
    WHERE id = v_referral.letter_id;
  END IF;

  UPDATE public.letter_referrals
  SET status = 'done', completed_by = auth.uid(), completed_at = v_now
  WHERE id = v_referral.id AND status = 'pending';

  IF v_referral.action = 'review' AND v_direction = 'outgoing' THEN
    INSERT INTO public.letter_referrals (letter_id, referred_to, action, note, created_by)
    VALUES (v_referral.letter_id, v_manager_id, 'signature',
      'بررسی کارشناسی تکمیل شد؛ جهت تأیید و امضای مدیر ارجاع شد.', auth.uid());
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_letter_referral(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_letter_referral(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_letter_referral_recipient()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_letter_no bigint;
  v_subject text;
  v_title text;
  v_body text;
BEGIN
  SELECT l.letter_no, l.subject INTO v_letter_no, v_subject
  FROM public.letters l WHERE l.id = NEW.letter_id;

  IF NEW.action = 'signature' THEN
    v_title := 'نامه در انتظار امضای مدیر';
    v_body := 'نامه شماره ' || COALESCE(v_letter_no::text, '—') ||
      ' با موضوع «' || COALESCE(left(v_subject, 160), 'بدون موضوع') ||
      '» پس از بررسی کارشناسی برای تأیید و امضاء ارجاع شد.';
  ELSIF NEW.action = 'review' THEN
    v_title := 'نامه جدید برای بررسی کارشناسی';
    v_body := 'نامه شماره ' || COALESCE(v_letter_no::text, '—') ||
      ' با موضوع «' || COALESCE(left(v_subject, 160), 'بدون موضوع') ||
      '» برای بررسی به کارتابل شما ارجاع شد.';
  ELSE
    v_title := 'نامه برای پیگیری ارجاع شد';
    v_body := 'نامه شماره ' || COALESCE(v_letter_no::text, '—') ||
      ' با موضوع «' || COALESCE(left(v_subject, 160), 'بدون موضوع') ||
      '» برای پیگیری به کارتابل شما ارجاع شد.';
  END IF;

  INSERT INTO public.staff_notifications(user_id, notification_type, title, body, letter_id, referral_id)
  VALUES (NEW.referred_to, 'letter_referral', v_title, v_body, NEW.letter_id, NEW.id)
  ON CONFLICT (referral_id, notification_type) DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_letter_referral_recipient() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_letter_referral_recipient ON public.letter_referrals;
CREATE TRIGGER notify_letter_referral_recipient
AFTER INSERT ON public.letter_referrals
FOR EACH ROW EXECUTE FUNCTION public.notify_letter_referral_recipient();

CREATE OR REPLACE FUNCTION public.complete_signature_referral_after_manager_sign()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF NEW.direction = 'outgoing' AND NEW.status = 'امضا شده' AND OLD.status = 'در انتظار تأیید مدیر' THEN
    UPDATE public.letter_referrals
    SET status = 'done', completed_by = auth.uid(), completed_at = now()
    WHERE letter_id = NEW.id AND action = 'signature' AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_signature_referral_after_manager_sign() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS complete_signature_referral_after_manager_sign ON public.letters;
CREATE TRIGGER complete_signature_referral_after_manager_sign
AFTER UPDATE OF status ON public.letters
FOR EACH ROW EXECUTE FUNCTION public.complete_signature_referral_after_manager_sign();
