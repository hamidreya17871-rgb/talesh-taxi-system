-- Explicit driver identification, right of defense before committee verdict,
-- and a separately audited appeal/reconsideration path after manager-final verdict.
ALTER TABLE public.line_violation_reports
  ADD COLUMN IF NOT EXISTS accused_driver_id uuid REFERENCES public.drivers(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS accused_driver_assigned_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS accused_driver_assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS accused_driver_assignment_note text,
  ADD COLUMN IF NOT EXISTS driver_defense text,
  ADD COLUMN IF NOT EXISTS driver_defense_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS driver_appeal text,
  ADD COLUMN IF NOT EXISTS driver_appeal_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS driver_appeal_status text,
  ADD COLUMN IF NOT EXISTS driver_appeal_review_note text,
  ADD COLUMN IF NOT EXISTS driver_appeal_reviewed_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS driver_appeal_reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS appeal_revised_decision text,
  ADD COLUMN IF NOT EXISTS appeal_revised_note text,
  ADD COLUMN IF NOT EXISTS appeal_revised_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS appeal_revised_at timestamptz,
  ADD COLUMN IF NOT EXISTS appeal_revised_approved_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS appeal_revised_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS appeal_revised_order_note text;

ALTER TABLE public.line_violation_reports
  DROP CONSTRAINT IF EXISTS line_violation_reports_driver_appeal_status_check;
ALTER TABLE public.line_violation_reports
  ADD CONSTRAINT line_violation_reports_driver_appeal_status_check
  CHECK (driver_appeal_status IS NULL OR driver_appeal_status IN (
    'در انتظار بررسی', 'پذیرفته شد - در انتظار بازنگری کمیته', 'رد شد',
    'رأی بازنگری‌شده - در انتظار تأیید مدیر', 'تأیید نهایی بازنگری'
  ));

CREATE INDEX IF NOT EXISTS line_violation_reports_accused_driver_idx
  ON public.line_violation_reports (accused_driver_id, created_at DESC)
  WHERE accused_driver_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.line_violation_case_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.line_violation_reports(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (char_length(btrim(event_type)) BETWEEN 2 AND 80),
  note text NOT NULL CHECK (char_length(btrim(note)) BETWEEN 2 AND 3000),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.line_violation_case_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.line_violation_case_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.line_violation_case_events TO authenticated;
DROP POLICY IF EXISTS line_violation_case_events_read ON public.line_violation_case_events;
CREATE POLICY line_violation_case_events_read ON public.line_violation_case_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id = case_id
        AND (
          r.accused_driver_id = public.current_driver_id()
          OR r.reporter_user_id = (SELECT auth.uid())
          OR public.current_app_role() = 'manager'
          OR (
            public.current_app_role() = 'expert'
            AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND p.is_active AND p.approval_status = 'approved')
          )
        )
    )
  );

DROP POLICY IF EXISTS accused_driver_read_assigned_cases ON public.line_violation_reports;
CREATE POLICY accused_driver_read_assigned_cases ON public.line_violation_reports
  FOR SELECT TO authenticated
  USING (
    accused_driver_id IS NOT NULL
    AND accused_driver_id = public.current_driver_id()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'driver'
        AND p.is_active AND p.approval_status = 'approved'
    )
  );

CREATE OR REPLACE FUNCTION public.assign_line_violation_accused_driver(
  p_case_id uuid, p_driver_id uuid, p_assignment_note text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_role text; v_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  v_role := public.current_app_role();
  IF v_role NOT IN ('manager','expert') OR (
    v_role = 'expert' AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid())
        AND (NOT p.is_active OR p.approval_status <> 'approved' OR COALESCE(p.is_disciplinary_committee,false))
    )
  ) THEN RAISE EXCEPTION 'Only authorized inspection staff may identify the accused driver'; END IF;
  IF char_length(btrim(coalesce(p_assignment_note,''))) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'A reason for identifying the driver is required'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.drivers d
    JOIN public.profiles p ON p.driver_id = d.id
    WHERE d.id = p_driver_id AND p.role = 'driver'
      AND p.is_active AND p.approval_status = 'approved'
  ) THEN RAISE EXCEPTION 'Selected driver has no active approved driver account'; END IF;
  SELECT status INTO v_status FROM public.line_violation_reports WHERE id = p_case_id FOR UPDATE;
  IF NOT FOUND OR v_status IN ('رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی','مختومه') THEN
    RAISE EXCEPTION 'Driver identity cannot be assigned at this stage'; END IF;
  IF EXISTS (SELECT 1 FROM public.line_violation_reports WHERE id = p_case_id AND accused_driver_id IS NOT NULL) THEN
    RAISE EXCEPTION 'An accused driver has already been assigned; reassignment requires a separate formal correction'; END IF;
  UPDATE public.line_violation_reports
    SET accused_driver_id = p_driver_id, accused_driver_assigned_by = auth.uid(),
        accused_driver_assigned_at = now(), accused_driver_assignment_note = btrim(p_assignment_note)
    WHERE id = p_case_id;
  INSERT INTO public.line_violation_case_events(case_id,actor_user_id,event_type,note)
    VALUES(p_case_id,auth.uid(),'تعیین راننده مورد اتهام',btrim(p_assignment_note));
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_line_violation_driver_defense(p_case_id uuid, p_defense text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_driver_id uuid; v_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF char_length(btrim(coalesce(p_defense,''))) NOT BETWEEN 10 AND 3000 THEN
    RAISE EXCEPTION 'Defense must contain 10 to 3000 characters'; END IF;
  SELECT accused_driver_id,status INTO v_driver_id,v_status
    FROM public.line_violation_reports WHERE id = p_case_id FOR UPDATE;
  IF NOT FOUND OR v_driver_id IS DISTINCT FROM public.current_driver_id()
     OR v_status <> 'ارجاع به کمیته انضباطی' THEN
    RAISE EXCEPTION 'Defense is available only to the identified driver before the committee verdict'; END IF;
  IF EXISTS (SELECT 1 FROM public.line_violation_reports WHERE id = p_case_id AND driver_defense_submitted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'A defense has already been submitted for this case'; END IF;
  UPDATE public.line_violation_reports
    SET driver_defense = btrim(p_defense), driver_defense_submitted_at = now()
    WHERE id = p_case_id;
  INSERT INTO public.line_violation_case_events(case_id,actor_user_id,event_type,note)
    VALUES(p_case_id,auth.uid(),'دفاعیه راننده ثبت شد',btrim(p_defense));
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_line_violation_driver_appeal(p_case_id uuid, p_appeal text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_driver_id uuid; v_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF char_length(btrim(coalesce(p_appeal,''))) NOT BETWEEN 10 AND 3000 THEN
    RAISE EXCEPTION 'Appeal must contain 10 to 3000 characters'; END IF;
  SELECT accused_driver_id,status INTO v_driver_id,v_status
    FROM public.line_violation_reports WHERE id = p_case_id FOR UPDATE;
  IF NOT FOUND OR v_driver_id IS DISTINCT FROM public.current_driver_id()
     OR v_status <> 'تأیید نهایی رأی' THEN
    RAISE EXCEPTION 'Appeal is available only to the identified driver after the manager-final verdict'; END IF;
  IF EXISTS (SELECT 1 FROM public.line_violation_reports WHERE id = p_case_id AND driver_appeal_submitted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'An appeal has already been submitted for this case'; END IF;
  UPDATE public.line_violation_reports
    SET driver_appeal = btrim(p_appeal), driver_appeal_submitted_at = now(),
        driver_appeal_status = 'در انتظار بررسی'
    WHERE id = p_case_id;
  INSERT INTO public.line_violation_case_events(case_id,actor_user_id,event_type,note)
    VALUES(p_case_id,auth.uid(),'اعتراض راننده به رأی نهایی ثبت شد',btrim(p_appeal));
END;
$$;

CREATE OR REPLACE FUNCTION public.review_line_violation_driver_appeal(
  p_case_id uuid, p_accept boolean, p_review_note text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_role text; v_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  v_role := public.current_app_role();
  IF v_role <> 'expert' OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
      AND p.is_disciplinary_committee
  ) THEN RAISE EXCEPTION 'Only an approved disciplinary committee member may review an appeal'; END IF;
  IF char_length(btrim(coalesce(p_review_note,''))) NOT BETWEEN 5 AND 2000 THEN
    RAISE EXCEPTION 'A reasoned appeal review is required'; END IF;
  SELECT driver_appeal_status INTO v_status FROM public.line_violation_reports
    WHERE id = p_case_id FOR UPDATE;
  IF v_status IS DISTINCT FROM 'در انتظار بررسی' THEN RAISE EXCEPTION 'Appeal is not awaiting review'; END IF;
  UPDATE public.line_violation_reports
    SET driver_appeal_status = CASE WHEN p_accept THEN 'پذیرفته شد - در انتظار بازنگری کمیته' ELSE 'رد شد' END,
        driver_appeal_review_note = btrim(p_review_note),
        driver_appeal_reviewed_by = auth.uid(), driver_appeal_reviewed_at = now()
    WHERE id = p_case_id;
  INSERT INTO public.line_violation_case_events(case_id,actor_user_id,event_type,note)
    VALUES(p_case_id,auth.uid(),CASE WHEN p_accept THEN 'اعتراض پذیرفته شد و به بازنگری ارجاع شد' ELSE 'اعتراض رد شد' END,btrim(p_review_note));
END;
$$;

CREATE OR REPLACE FUNCTION public.record_line_violation_appeal_reconsideration(
  p_case_id uuid, p_decision text, p_note text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() <> 'expert' OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
      AND p.is_disciplinary_committee
  ) THEN RAISE EXCEPTION 'Only an approved disciplinary committee member may reconsider the verdict'; END IF;
  IF p_decision NOT IN ('عدم احراز تخلف','تذکر کتبی','اخطار رسمی','تعلیق موقت فعالیت','پیشنهاد لغو پروانه فعالیت','تکمیل تحقیقات و ارائه مستندات')
     OR char_length(btrim(coalesce(p_note,''))) NOT BETWEEN 5 AND 3000 THEN
    RAISE EXCEPTION 'A valid reconsidered decision and reason are required'; END IF;
  UPDATE public.line_violation_reports
    SET appeal_revised_decision = p_decision, appeal_revised_note = btrim(p_note),
        appeal_revised_by = auth.uid(), appeal_revised_at = now(),
        driver_appeal_status = 'رأی بازنگری‌شده - در انتظار تأیید مدیر'
    WHERE id = p_case_id AND driver_appeal_status = 'پذیرفته شد - در انتظار بازنگری کمیته';
  IF NOT FOUND THEN RAISE EXCEPTION 'No accepted appeal is awaiting reconsideration'; END IF;
  INSERT INTO public.line_violation_case_events(case_id,actor_user_id,event_type,note)
    VALUES(p_case_id,auth.uid(),'رأی بازنگری‌شده کمیته ثبت شد',btrim(p_note));
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_line_violation_appeal_reconsideration(
  p_case_id uuid, p_order_note text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() <> 'manager' THEN
    RAISE EXCEPTION 'Only the organization manager may approve the reconsidered verdict'; END IF;
  IF char_length(btrim(coalesce(p_order_note,''))) NOT BETWEEN 5 AND 2000 THEN
    RAISE EXCEPTION 'A manager order of 5 to 2000 characters is required'; END IF;
  UPDATE public.line_violation_reports
    SET committee_decision = appeal_revised_decision,
        committee_note = appeal_revised_note,
        committee_decided_by = appeal_revised_by,
        committee_decided_at = appeal_revised_at,
        verdict_approved_by = auth.uid(),
        verdict_approved_at = now(),
        verdict_order_note = btrim(p_order_note),
        appeal_revised_approved_by = auth.uid(),
        appeal_revised_approved_at = now(),
        appeal_revised_order_note = btrim(p_order_note),
        driver_appeal_status = 'تأیید نهایی بازنگری'
    WHERE id = p_case_id
      AND driver_appeal_status = 'رأی بازنگری‌شده - در انتظار تأیید مدیر'
      AND appeal_revised_decision IS NOT NULL
      AND appeal_revised_by IS NOT NULL
      AND appeal_revised_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'No reconsidered verdict is awaiting manager approval'; END IF;
  INSERT INTO public.line_violation_case_events(case_id,actor_user_id,event_type,note)
    VALUES(p_case_id,auth.uid(),'رأی بازنگری‌شده با دستور مدیر نهایی شد',btrim(p_order_note));
END;
$$;

REVOKE ALL ON FUNCTION public.assign_line_violation_accused_driver(uuid,uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_line_violation_driver_defense(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_line_violation_driver_appeal(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_line_violation_driver_appeal(uuid,boolean,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_line_violation_appeal_reconsideration(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_line_violation_appeal_reconsideration(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_line_violation_accused_driver(uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_line_violation_driver_defense(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_line_violation_driver_appeal(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_line_violation_driver_appeal(uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_line_violation_appeal_reconsideration(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_line_violation_appeal_reconsideration(uuid,text) TO authenticated;
