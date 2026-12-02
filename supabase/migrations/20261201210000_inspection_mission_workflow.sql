-- Formal assignment and audited execution of field inspection missions.
CREATE TABLE IF NOT EXISTS public.inspection_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inspector_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  assigned_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  purpose text NOT NULL CHECK (char_length(trim(purpose)) BETWEEN 10 AND 2000),
  location text NOT NULL CHECK (char_length(trim(location)) BETWEEN 3 AND 240),
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'تخصیص‌یافته'
    CHECK (status IN ('تخصیص‌یافته','در حال انجام','انجام شد','لغو شد')),
  result_note text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inspection_missions_completion_check CHECK (
    status <> 'انجام شد'
    OR (completed_at IS NOT NULL AND char_length(trim(coalesce(result_note,''))) >= 10)
  )
);
CREATE INDEX IF NOT EXISTS inspection_missions_inspector_schedule_idx
  ON public.inspection_missions(inspector_user_id, scheduled_for DESC);
CREATE INDEX IF NOT EXISTS inspection_missions_status_schedule_idx
  ON public.inspection_missions(status, scheduled_for);

ALTER TABLE public.inspection_missions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inspection_missions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.inspection_missions TO authenticated;

DROP POLICY IF EXISTS inspection_missions_read_assigned_or_management ON public.inspection_missions;
CREATE POLICY inspection_missions_read_assigned_or_management
  ON public.inspection_missions FOR SELECT TO authenticated
  USING (
    inspector_user_id = (SELECT auth.uid())
    OR public.current_app_role() IN ('manager','admin')
  );

CREATE TABLE IF NOT EXISTS public.inspection_mission_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mission_id uuid NOT NULL REFERENCES public.inspection_missions(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  old_status text,
  new_status text NOT NULL,
  note text NOT NULL CHECK (char_length(trim(note)) BETWEEN 5 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inspection_mission_events_mission_idx
  ON public.inspection_mission_events(mission_id, created_at DESC);
ALTER TABLE public.inspection_mission_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inspection_mission_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.inspection_mission_events TO authenticated;

DROP POLICY IF EXISTS inspection_mission_events_read_authorized ON public.inspection_mission_events;
CREATE POLICY inspection_mission_events_read_authorized
  ON public.inspection_mission_events FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id = mission_id AND m.inspector_user_id = (SELECT auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.create_inspection_mission(
  p_inspector_user_id uuid,
  p_title text,
  p_purpose text,
  p_location text,
  p_scheduled_for timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR COALESCE(public.current_app_role(),'') NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'Only the organization manager may assign inspection missions';
  END IF;
  IF p_inspector_user_id IS NULL
     OR char_length(trim(coalesce(p_title,''))) NOT BETWEEN 3 AND 160
     OR char_length(trim(coalesce(p_purpose,''))) NOT BETWEEN 10 AND 2000
     OR char_length(trim(coalesce(p_location,''))) NOT BETWEEN 3 AND 240
     OR p_scheduled_for IS NULL THEN
    RAISE EXCEPTION 'Inspection mission details are incomplete';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = p_inspector_user_id
      AND p.role = 'expert'
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND COALESCE(p.is_organization_inspector,false) = true
      AND COALESCE(p.is_disciplinary_committee,false) = false
  ) THEN
    RAISE EXCEPTION 'Selected user is not an active approved organization inspector';
  END IF;

  INSERT INTO public.inspection_missions(
    inspector_user_id, assigned_by, title, purpose, location, scheduled_for
  ) VALUES (
    p_inspector_user_id, auth.uid(), trim(p_title), trim(p_purpose), trim(p_location), p_scheduled_for
  ) RETURNING id INTO v_id;

  INSERT INTO public.inspection_mission_events(
    mission_id, actor_id, old_status, new_status, note
  ) VALUES (v_id, auth.uid(), NULL, 'تخصیص‌یافته', 'مأموریت توسط مدیر سازمان تخصیص یافت');

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_inspection_mission(
  p_mission_id uuid,
  p_new_status text,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_inspector uuid;
  v_old_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  v_role := public.current_app_role();
  SELECT inspector_user_id, status
    INTO v_inspector, v_old_status
  FROM public.inspection_missions
  WHERE id = p_mission_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inspection mission not found';
  END IF;
  IF char_length(trim(coalesce(p_note,''))) NOT BETWEEN 5 AND 2000 THEN
    RAISE EXCEPTION 'A mission update note of 5 to 2000 characters is required';
  END IF;

  IF v_old_status = 'تخصیص‌یافته'
     AND p_new_status = 'در حال انجام'
     AND (auth.uid() = v_inspector OR v_role IN ('manager','admin')) THEN
    UPDATE public.inspection_missions
    SET status = p_new_status, started_at = COALESCE(started_at, now()),
        result_note = trim(p_note), updated_at = now()
    WHERE id = p_mission_id;
  ELSIF v_old_status = 'در حال انجام'
     AND p_new_status = 'انجام شد'
     AND (auth.uid() = v_inspector OR v_role IN ('manager','admin'))
     AND char_length(trim(p_note)) >= 10 THEN
    UPDATE public.inspection_missions
    SET status = p_new_status, completed_at = now(),
        result_note = trim(p_note), updated_at = now()
    WHERE id = p_mission_id;
  ELSIF v_old_status IN ('تخصیص‌یافته','در حال انجام')
     AND p_new_status = 'لغو شد'
     AND v_role IN ('manager','admin') THEN
    UPDATE public.inspection_missions
    SET status = p_new_status, result_note = trim(p_note), updated_at = now()
    WHERE id = p_mission_id;
  ELSE
    RAISE EXCEPTION 'Invalid or unauthorized inspection mission transition: % -> %', v_old_status, p_new_status;
  END IF;

  INSERT INTO public.inspection_mission_events(
    mission_id, actor_id, old_status, new_status, note
  ) VALUES (p_mission_id, auth.uid(), v_old_status, p_new_status, trim(p_note));
END;
$$;

REVOKE ALL ON FUNCTION public.create_inspection_mission(uuid,text,text,text,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_inspection_mission(uuid,text,text,text,timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.transition_inspection_mission(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_inspection_mission(uuid,text,text) TO authenticated;
