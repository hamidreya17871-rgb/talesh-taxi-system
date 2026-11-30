-- Extend the system administrator's consolidated role to the disciplinary
-- committee workspace while preserving the authenticated actor identity.
-- current_app_role() already maps an active approved admin to "manager" for
-- manager-order transitions. Committee verdicts are separately guarded below.

CREATE OR REPLACE FUNCTION public.is_active_system_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'admin'
      AND p.is_active = true
      AND p.approval_status = 'approved'
  );
$function$;

REVOKE ALL ON FUNCTION public.is_active_system_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_system_admin() TO authenticated;

DROP POLICY IF EXISTS disciplinary_committee_read_referred
  ON public.line_violation_reports;
CREATE POLICY disciplinary_committee_read_referred
  ON public.line_violation_reports
  FOR SELECT
  TO authenticated
  USING (
    status IN (
      'ارجاع به کمیته انضباطی',
      'رأی صادر شد - در انتظار تأیید مدیر',
      'تأیید نهایی رأی'
    )
    AND (
      EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert'
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND p.is_disciplinary_committee = true
      )
      OR public.is_active_system_admin()
    )
  );

DROP POLICY IF EXISTS disciplinary_committee_issue_verdict
  ON public.line_violation_reports;
CREATE POLICY disciplinary_committee_issue_verdict
  ON public.line_violation_reports
  FOR UPDATE
  TO authenticated
  USING (
    status = 'ارجاع به کمیته انضباطی'
    AND (
      EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert'
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND p.is_disciplinary_committee = true
      )
      OR public.is_active_system_admin()
    )
  )
  WITH CHECK (
    status = 'رأی صادر شد - در انتظار تأیید مدیر'
    AND committee_decision IS NOT NULL
    AND length(trim(committee_decision)) >= 3
    AND committee_decided_by = (SELECT auth.uid())
    AND committee_decided_at IS NOT NULL
  );

CREATE OR REPLACE FUNCTION public.enforce_line_violation_report_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_role text;
  v_is_committee boolean;
  v_is_admin boolean;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_role := public.current_app_role();
  SELECT
    coalesce(p.is_disciplinary_committee, false),
    (p.role = 'admin' AND p.is_active AND p.approval_status = 'approved')
  INTO v_is_committee, v_is_admin
  FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid());

  IF OLD.status = 'ارسال‌شده'
     AND NEW.status = 'دریافت توسط بازرس سازمان'
     AND v_role IN ('manager','expert') AND NOT v_is_committee THEN
    IF NEW.reviewed_by IS DISTINCT FROM (SELECT auth.uid()) OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspector receipt must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'دریافت توسط بازرس سازمان'
     AND NEW.status = 'در حال بررسی'
     AND v_role IN ('manager','expert') AND NOT v_is_committee THEN
    IF NEW.reviewed_by IS DISTINCT FROM (SELECT auth.uid()) OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspection start must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'در حال بررسی'
     AND NEW.status IN ('در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع')
     AND v_role IN ('manager','expert') AND NOT v_is_committee THEN
    IF NEW.reviewed_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.reviewed_at IS NULL
       OR NEW.settlement_attempted_at IS NULL
       OR length(trim(coalesce(NEW.settlement_note,''))) < 5
       OR NEW.committee_decision IS NOT NULL
       OR NEW.committee_decided_by IS NOT NULL
       OR NEW.committee_decided_at IS NOT NULL THEN
      RAISE EXCEPTION 'A documented settlement attempt by the reviewer is required';
    END IF;
  ELSIF OLD.status = 'در انتظار تأیید سازش توسط مدیر'
     AND NEW.status = 'مختومه'
     AND v_role = 'manager' THEN
    IF NEW.settlement_approved_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.settlement_approved_at IS NULL
       OR length(trim(coalesce(NEW.settlement_order_note,''))) < 5
       OR NEW.committee_decision IS DISTINCT FROM OLD.committee_decision
       OR NEW.committee_decided_by IS DISTINCT FROM OLD.committee_decided_by
       OR NEW.committee_decided_at IS DISTINCT FROM OLD.committee_decided_at
       OR NEW.referral_order_by IS DISTINCT FROM OLD.referral_order_by
       OR NEW.referral_order_at IS DISTINCT FROM OLD.referral_order_at
       OR NEW.referral_order_note IS DISTINCT FROM OLD.referral_order_note
       OR NEW.verdict_approved_by IS DISTINCT FROM OLD.verdict_approved_by
       OR NEW.verdict_approved_at IS DISTINCT FROM OLD.verdict_approved_at
       OR NEW.verdict_order_note IS DISTINCT FROM OLD.verdict_order_note THEN
      RAISE EXCEPTION 'Manager settlement approval and order are required; prior decisions are immutable';
    END IF;
  ELSIF OLD.status = 'در انتظار دستور مدیر برای ارجاع'
     AND NEW.status = 'ارجاع به کمیته انضباطی'
     AND v_role = 'manager' THEN
    IF NEW.referral_order_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.referral_order_at IS NULL
       OR length(trim(coalesce(NEW.referral_order_note,''))) < 5
       OR NEW.committee_decision IS DISTINCT FROM OLD.committee_decision
       OR NEW.committee_decided_by IS DISTINCT FROM OLD.committee_decided_by
       OR NEW.committee_decided_at IS DISTINCT FROM OLD.committee_decided_at
       OR NEW.settlement_approved_by IS DISTINCT FROM OLD.settlement_approved_by
       OR NEW.settlement_approved_at IS DISTINCT FROM OLD.settlement_approved_at
       OR NEW.settlement_order_note IS DISTINCT FROM OLD.settlement_order_note
       OR NEW.verdict_approved_by IS DISTINCT FROM OLD.verdict_approved_by
       OR NEW.verdict_approved_at IS DISTINCT FROM OLD.verdict_approved_at
       OR NEW.verdict_order_note IS DISTINCT FROM OLD.verdict_order_note THEN
      RAISE EXCEPTION 'Manager referral order is required; committee verdict fields cannot be pre-filled';
    END IF;
  ELSIF OLD.status = 'ارجاع به کمیته انضباطی'
     AND NEW.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND ((v_role = 'expert' AND v_is_committee) OR v_is_admin) THEN
    IF NEW.committee_decided_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.committee_decided_at IS NULL
       OR NEW.committee_decision IS NULL
       OR NEW.settlement_approved_by IS DISTINCT FROM OLD.settlement_approved_by
       OR NEW.settlement_approved_at IS DISTINCT FROM OLD.settlement_approved_at
       OR NEW.settlement_order_note IS DISTINCT FROM OLD.settlement_order_note
       OR NEW.referral_order_by IS DISTINCT FROM OLD.referral_order_by
       OR NEW.referral_order_at IS DISTINCT FROM OLD.referral_order_at
       OR NEW.referral_order_note IS DISTINCT FROM OLD.referral_order_note
       OR NEW.verdict_approved_by IS DISTINCT FROM OLD.verdict_approved_by
       OR NEW.verdict_approved_at IS DISTINCT FROM OLD.verdict_approved_at
       OR NEW.verdict_order_note IS DISTINCT FROM OLD.verdict_order_note THEN
      RAISE EXCEPTION 'A committee member or system administrator must issue the verdict; manager approval fields are immutable';
    END IF;
  ELSIF OLD.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND NEW.status = 'تأیید نهایی رأی'
     AND v_role = 'manager' THEN
    IF OLD.committee_decision IS NULL
       OR OLD.committee_decided_by IS NULL
       OR OLD.committee_decided_at IS NULL
       OR OLD.committee_decided_by = (SELECT auth.uid())
       OR NEW.committee_decision IS DISTINCT FROM OLD.committee_decision
       OR NEW.committee_note IS DISTINCT FROM OLD.committee_note
       OR NEW.committee_decided_by IS DISTINCT FROM OLD.committee_decided_by
       OR NEW.committee_decided_at IS DISTINCT FROM OLD.committee_decided_at
       OR NEW.verdict_approved_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.verdict_approved_at IS NULL
       OR length(trim(coalesce(NEW.verdict_order_note,''))) < 5
       OR NEW.settlement_approved_by IS DISTINCT FROM OLD.settlement_approved_by
       OR NEW.settlement_approved_at IS DISTINCT FROM OLD.settlement_approved_at
       OR NEW.settlement_order_note IS DISTINCT FROM OLD.settlement_order_note
       OR NEW.referral_order_by IS DISTINCT FROM OLD.referral_order_by
       OR NEW.referral_order_at IS DISTINCT FROM OLD.referral_order_at
       OR NEW.referral_order_note IS DISTINCT FROM OLD.referral_order_note THEN
      RAISE EXCEPTION 'Manager cannot alter the committee verdict; a separate manager order is required';
    END IF;
  ELSIF OLD.status = 'ارجاع به مدیریت'
     AND NEW.status = 'در حال بررسی'
     AND v_role = 'manager' THEN
    IF NEW.reviewed_by IS DISTINCT FROM (SELECT auth.uid()) OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'A manager must explicitly reopen this legacy referral into inspection';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid or unauthorized report status transition: % -> %', OLD.status, NEW.status;
  END IF;

  RETURN NEW;
END;
$function$;


-- Admin is mapped to the manager workspace by current_app_role(), but this
-- referral RPC performs its own explicit profile-role check. Include the
-- active, approved system administrator here as well; keep recipient checks
-- restricted to actual active manager/expert staff.
CREATE OR REPLACE FUNCTION public.create_letter_referral(
  p_letter_id uuid,
  p_referred_to uuid,
  p_action text,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_referral_id uuid;
  v_role text;
  v_direction text;
  v_status text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role
    INTO v_role
  FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid())
    AND p.role IN ('manager', 'expert', 'admin')
    AND p.is_active = true
    AND p.approval_status = 'approved'
    AND COALESCE(p.is_disciplinary_committee, false) = false;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('review', 'follow-up', 'signature') THEN
    RAISE EXCEPTION 'نوع ارجاع معتبر نیست.' USING ERRCODE = '22023';
  END IF;
  IF p_note IS NOT NULL AND length(p_note) > 2000 THEN
    RAISE EXCEPTION 'توضیح ارجاع بیش از حد مجاز است.' USING ERRCODE = '22023';
  END IF;
  IF p_referred_to IS NULL OR p_referred_to = (SELECT auth.uid()) OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = p_referred_to
      AND p.role IN ('manager', 'expert')
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND COALESCE(p.is_disciplinary_committee, false) = false
  ) THEN
    RAISE EXCEPTION 'گیرنده ارجاع فعال و تأییدشده نیست.' USING ERRCODE = '23514';
  END IF;

  SELECT l.direction, l.status
    INTO v_direction, v_status
  FROM public.letters l
  WHERE l.id = p_letter_id
    AND l.deleted_at IS NULL
    AND l.status NOT IN ('امضا شده', 'مختومه')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه پیدا نشد، بایگانی شده یا امکان ارجاع ندارد.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing' AND v_status IN ('امضا شده', 'مختومه') THEN
    RAISE EXCEPTION 'نامه امضا شده یا مختومه امکان ارجاع مجدد ندارد.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing'
     AND v_status IN ('صادر شده', 'در انتظار پاسخ')
     AND p_action <> 'follow-up' THEN
    RAISE EXCEPTION 'پس از صدور نامه، فقط ارجاع برای پیگیری مجاز است.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.letter_referrals (letter_id, referred_to, action, note, created_by)
  VALUES (p_letter_id, p_referred_to, p_action, NULLIF(btrim(p_note), ''), (SELECT auth.uid()))
  RETURNING id INTO v_referral_id;

  IF v_direction <> 'outgoing' THEN
    UPDATE public.letters SET status = 'ارجاع شده' WHERE id = p_letter_id;
  END IF;

  RETURN v_referral_id;
END;
$function$;
