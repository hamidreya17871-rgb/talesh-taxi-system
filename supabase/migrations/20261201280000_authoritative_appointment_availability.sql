-- Return authoritative appointment capacity counts; do not infer availability from a capped client-side history list.
CREATE OR REPLACE FUNCTION public.list_driver_appointment_slot_availability()
RETURNS TABLE (
  id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  capacity integer,
  note text,
  reserved_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  v_role := public.current_app_role();

  IF v_role = 'driver' THEN
    IF public.current_driver_id() IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.is_active = true
        AND p.approval_status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Only an active approved linked driver may view appointment availability';
    END IF;
  ELSIF v_role = 'expert' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert'
        AND p.is_active = true
        AND p.approval_status = 'approved'
        AND NOT COALESCE(p.is_disciplinary_committee, false)
    ) THEN
      RAISE EXCEPTION 'Not authorized to view appointment availability';
    END IF;
  ELSIF v_role NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'Not authorized to view appointment availability';
  END IF;

  RETURN QUERY
  SELECT
    s.id,
    s.starts_at,
    s.ends_at,
    s.capacity,
    s.note,
    count(a.id) FILTER (WHERE a.status IN ('در انتظار تأیید','تأیید شد'))::bigint
  FROM public.driver_appointment_slots s
  LEFT JOIN public.driver_appointments a ON a.slot_id = s.id
  WHERE s.is_active = true
    AND s.starts_at > now()
  GROUP BY s.id
  ORDER BY s.starts_at;
END;
$$;

REVOKE ALL ON FUNCTION public.list_driver_appointment_slot_availability() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_driver_appointment_slot_availability() TO authenticated;
