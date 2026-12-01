-- Ensure only active, approved, non-committee experts can read or process driver service requests.
-- Managers and approved system administrators retain their existing operational access.

DROP POLICY IF EXISTS staff_read_driver_service_requests ON public.driver_service_requests;
CREATE POLICY staff_read_driver_service_requests
  ON public.driver_service_requests FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert'
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND COALESCE(p.is_disciplinary_committee,false) = false
      )
    )
  );

DROP POLICY IF EXISTS staff_read_driver_service_request_events ON public.driver_service_request_events;
CREATE POLICY staff_read_driver_service_request_events
  ON public.driver_service_request_events FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert'
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND COALESCE(p.is_disciplinary_committee,false) = false
      )
    )
  );

CREATE OR REPLACE FUNCTION public.transition_driver_service_request(
  p_request_id uuid,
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
  v_is_authorized_expert boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_role := public.current_app_role();
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'expert'
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND COALESCE(p.is_disciplinary_committee,false) = false
  ) INTO v_is_authorized_expert;

  IF v_role NOT IN ('manager','admin','expert')
     OR (v_role = 'expert' AND NOT v_is_authorized_expert) THEN
    RAISE EXCEPTION 'Not authorized to process driver service requests';
  END IF;

  IF char_length(trim(coalesce(p_staff_note,''))) NOT BETWEEN 5 AND 2000 THEN
    RAISE EXCEPTION 'A staff note of 5 to 2000 characters is required';
  END IF;

  SELECT status
    INTO v_old_status
  FROM public.driver_service_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver service request not found';
  END IF;

  IF v_old_status = 'ثبت‌شده'
     AND p_new_status = 'در حال بررسی'
     AND v_role IN ('manager','admin','expert') THEN
    UPDATE public.driver_service_requests
    SET status = p_new_status,
        staff_note = trim(p_staff_note),
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        updated_at = now()
    WHERE id = p_request_id;
  ELSIF v_old_status = 'در حال بررسی'
     AND p_new_status IN ('تأیید شد','رد شد')
     AND v_role = 'manager' THEN
    UPDATE public.driver_service_requests
    SET status = p_new_status,
        staff_note = trim(p_staff_note),
        decided_by = auth.uid(),
        decided_at = now(),
        updated_at = now()
    WHERE id = p_request_id;
  ELSE
    RAISE EXCEPTION 'Invalid or unauthorized driver service request transition: % -> %', v_old_status, p_new_status;
  END IF;

  INSERT INTO public.driver_service_request_events(
    request_id, actor_id, old_status, new_status, note
  ) VALUES (p_request_id, auth.uid(), v_old_status, p_new_status, trim(p_staff_note));
END;
$$;

REVOKE ALL ON FUNCTION public.transition_driver_service_request(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_driver_service_request(uuid,text,text) TO authenticated;
