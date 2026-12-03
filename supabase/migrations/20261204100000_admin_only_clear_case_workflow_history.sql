/*
  Allow only the system administrator (profiles.role = 'admin') to clear
  workflow history for an inspection report or a secretariat letter.
  The parent record is preserved. Every clear operation leaves an audit entry.
*/
CREATE TABLE IF NOT EXISTS public.case_history_clear_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  module text NOT NULL CHECK (module IN ('inspection', 'secretariat')),
  record_id uuid NOT NULL,
  deleted_event_count integer NOT NULL DEFAULT 0,
  deleted_referral_count integer NOT NULL DEFAULT 0,
  cleared_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cleared_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.case_history_clear_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.case_history_clear_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.case_history_clear_audit TO authenticated;
DROP POLICY IF EXISTS system_admin_read_case_history_clear_audit ON public.case_history_clear_audit;
CREATE POLICY system_admin_read_case_history_clear_audit
  ON public.case_history_clear_audit FOR SELECT TO authenticated
  USING (public.current_app_role() = 'admin');

CREATE OR REPLACE FUNCTION public.clear_case_workflow_history(
  p_module text,
  p_record_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_events integer := 0;
  v_referrals integer := 0;
BEGIN
  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;

  IF p_module = 'inspection' THEN
    IF NOT EXISTS (SELECT 1 FROM public.line_violation_reports r WHERE r.id = p_record_id) THEN
      RAISE EXCEPTION 'record_not_found' USING ERRCODE = 'P0002';
    END IF;
    DELETE FROM public.line_violation_report_events WHERE report_id = p_record_id;
    GET DIAGNOSTICS v_events = ROW_COUNT;
  ELSIF p_module = 'secretariat' THEN
    IF NOT EXISTS (SELECT 1 FROM public.letters l WHERE l.id = p_record_id) THEN
      RAISE EXCEPTION 'record_not_found' USING ERRCODE = 'P0002';
    END IF;
    DELETE FROM public.letter_workflow_events WHERE letter_id = p_record_id;
    GET DIAGNOSTICS v_events = ROW_COUNT;
    DELETE FROM public.letter_referrals WHERE letter_id = p_record_id;
    GET DIAGNOSTICS v_referrals = ROW_COUNT;
  ELSE
    RAISE EXCEPTION 'invalid_module' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.case_history_clear_audit
    (module, record_id, deleted_event_count, deleted_referral_count, cleared_by)
  VALUES (p_module, p_record_id, v_events, v_referrals, auth.uid());

  RETURN jsonb_build_object(
    'cleared', true,
    'deleted_event_count', v_events,
    'deleted_referral_count', v_referrals
  );
END;
$$;

REVOKE ALL ON FUNCTION public.clear_case_workflow_history(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_case_workflow_history(text, uuid) TO authenticated;
