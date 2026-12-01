-- Manager-only monthly staff activity report from existing immutable workflow ledgers.
CREATE OR REPLACE FUNCTION public.get_monthly_organization_staff_activity(
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  staff_user_id uuid,
  staff_name text,
  staff_role text,
  total_actions bigint,
  secretariat_actions bigint,
  inspection_actions bigint,
  citizen_service_actions bigint,
  driver_service_actions bigint,
  appointment_actions bigint,
  disciplinary_actions bigint,
  last_activity_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'manager' THEN
    RAISE EXCEPTION 'Only the organization manager may view staff activity reports';
  END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL
     OR p_end_date < p_start_date
     OR p_end_date - p_start_date > 92 THEN
    RAISE EXCEPTION 'Report date range must be valid and no longer than 93 days';
  END IF;

  RETURN QUERY
  WITH events AS (
    SELECT e.actor_id AS actor_id, 'secretariat'::text AS category, e.created_at
    FROM public.letter_workflow_events e
    WHERE e.actor_id IS NOT NULL
      AND e.created_at >= (p_start_date::timestamp AT TIME ZONE 'Asia/Tehran')
      AND e.created_at < ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Tehran')

    UNION ALL
    SELECT e.actor_id, 'inspection', e.created_at
    FROM public.inspection_mission_events e
    WHERE e.actor_id IS NOT NULL
      AND e.created_at >= (p_start_date::timestamp AT TIME ZONE 'Asia/Tehran')
      AND e.created_at < ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Tehran')

    UNION ALL
    SELECT e.actor_id, 'inspection', e.event_at
    FROM public.line_violation_report_events e
    WHERE e.actor_id IS NOT NULL
      AND e.event_at >= (p_start_date::timestamp AT TIME ZONE 'Asia/Tehran')
      AND e.event_at < ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Tehran')

    UNION ALL
    SELECT e.actor_id, 'citizen', e.created_at
    FROM public.citizen_violation_report_events e
    WHERE e.actor_id IS NOT NULL
      AND e.created_at >= (p_start_date::timestamp AT TIME ZONE 'Asia/Tehran')
      AND e.created_at < ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Tehran')

    UNION ALL
    SELECT e.actor_id, 'driver_service', e.created_at
    FROM public.driver_service_request_events e
    WHERE e.actor_id IS NOT NULL
      AND e.created_at >= (p_start_date::timestamp AT TIME ZONE 'Asia/Tehran')
      AND e.created_at < ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Tehran')

    UNION ALL
    SELECT e.actor_id, 'appointment', e.created_at
    FROM public.driver_appointment_events e
    WHERE e.actor_id IS NOT NULL
      AND e.created_at >= (p_start_date::timestamp AT TIME ZONE 'Asia/Tehran')
      AND e.created_at < ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Tehran')

    UNION ALL
    SELECT e.actor_user_id, 'disciplinary', e.created_at
    FROM public.line_violation_case_events e
    WHERE e.actor_user_id IS NOT NULL
      AND e.created_at >= (p_start_date::timestamp AT TIME ZONE 'Asia/Tehran')
      AND e.created_at < ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Tehran')
  ),
  aggregated AS (
    SELECT
      e.actor_id,
      count(*)::bigint AS total_actions,
      count(*) FILTER (WHERE e.category = 'secretariat')::bigint AS secretariat_actions,
      count(*) FILTER (WHERE e.category = 'inspection')::bigint AS inspection_actions,
      count(*) FILTER (WHERE e.category = 'citizen')::bigint AS citizen_service_actions,
      count(*) FILTER (WHERE e.category = 'driver_service')::bigint AS driver_service_actions,
      count(*) FILTER (WHERE e.category = 'appointment')::bigint AS appointment_actions,
      count(*) FILTER (WHERE e.category = 'disciplinary')::bigint AS disciplinary_actions,
      max(e.created_at) AS last_activity_at
    FROM events e
    GROUP BY e.actor_id
  )
  SELECT
    p.user_id,
    coalesce(nullif(btrim(p.full_name), ''), 'کارمند بدون نام ثبت‌شده'),
    p.role::text,
    coalesce(a.total_actions, 0),
    coalesce(a.secretariat_actions, 0),
    coalesce(a.inspection_actions, 0),
    coalesce(a.citizen_service_actions, 0),
    coalesce(a.driver_service_actions, 0),
    coalesce(a.appointment_actions, 0),
    coalesce(a.disciplinary_actions, 0),
    a.last_activity_at
  FROM public.profiles p
  LEFT JOIN aggregated a ON a.actor_id = p.user_id
  WHERE p.role IN ('manager', 'expert')
  ORDER BY coalesce(a.total_actions, 0) DESC, p.full_name;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_organization_staff_activity(date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_monthly_organization_staff_activity(date,date) TO authenticated;
