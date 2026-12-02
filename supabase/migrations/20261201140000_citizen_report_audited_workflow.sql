-- Citizen reports use an audited, role-aware state machine instead of unrestricted row updates.
CREATE TABLE IF NOT EXISTS public.citizen_violation_report_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.citizen_violation_reports(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  old_status text,
  new_status text NOT NULL,
  staff_note text NOT NULL CHECK (char_length(trim(staff_note)) BETWEEN 5 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.citizen_violation_report_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.citizen_violation_report_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.citizen_violation_report_events TO authenticated;

DROP POLICY IF EXISTS staff_read_citizen_violation_report_events ON public.citizen_violation_report_events;
CREATE POLICY staff_read_citizen_violation_report_events
  ON public.citizen_violation_report_events
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() = 'manager'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert'
        AND p.is_active = true
        AND p.approval_status = 'approved'
        AND COALESCE(p.is_organization_inspector, false) = true
        AND COALESCE(p.is_disciplinary_committee, false) = false
    )
  );

REVOKE UPDATE, DELETE ON public.citizen_violation_reports FROM authenticated;

CREATE OR REPLACE FUNCTION public.transition_citizen_violation_report(
  p_report_id uuid,
  p_new_status text,
  p_staff_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_old_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  v_role := public.current_app_role();
  IF v_role NOT IN ('manager','expert') OR (
    v_role = 'expert' AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND COALESCE(p.is_disciplinary_committee, false) = true
    )
  ) THEN
    RAISE EXCEPTION 'Only authorized inspection staff may process citizen reports';
  END IF;
  IF char_length(trim(coalesce(p_staff_note,''))) < 5
     OR char_length(p_staff_note) > 2000 THEN
    RAISE EXCEPTION 'A review note of 5 to 2000 characters is required';
  END IF;

  SELECT status INTO v_old_status
  FROM public.citizen_violation_reports
  WHERE id = p_report_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Citizen report not found';
  END IF;

  IF NOT (
    (v_old_status = 'دریافت‌شده' AND p_new_status = 'در حال بررسی')
    OR (v_old_status = 'در حال بررسی' AND p_new_status IN ('ارجاع به بازرسی','رسیدگی شد'))
    OR (v_old_status = 'ارجاع به بازرسی' AND p_new_status = 'در حال بررسی')
    OR (v_old_status = 'رسیدگی شد' AND p_new_status = 'مختومه' AND v_role = 'manager')
  ) THEN
    RAISE EXCEPTION 'Invalid or unauthorized citizen report transition: % -> %', v_old_status, p_new_status;
  END IF;

  UPDATE public.citizen_violation_reports
  SET status = p_new_status,
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      staff_note = trim(p_staff_note)
  WHERE id = p_report_id;

  INSERT INTO public.citizen_violation_report_events(
    report_id, actor_id, old_status, new_status, staff_note
  ) VALUES (
    p_report_id, auth.uid(), v_old_status, p_new_status, trim(p_staff_note)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_citizen_violation_report(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_citizen_violation_report(uuid,text,text) TO authenticated;
