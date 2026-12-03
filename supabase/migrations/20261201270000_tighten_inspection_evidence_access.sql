-- Tighten access to inspection missions and evidence after inspector deactivation or role changes.
-- Assigned inspectors retain access only while their organization-inspector approval is active.

DROP POLICY IF EXISTS inspection_missions_read_assigned_or_management ON public.inspection_missions;
CREATE POLICY inspection_missions_read_assigned_or_management
  ON public.inspection_missions FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      inspector_user_id = (SELECT auth.uid())
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert'
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND COALESCE(p.is_organization_inspector, false) = true
          AND COALESCE(p.is_disciplinary_committee, false) = false
      )
    )
  );

DROP POLICY IF EXISTS inspection_mission_events_read_authorized ON public.inspection_mission_events;
CREATE POLICY inspection_mission_events_read_authorized
  ON public.inspection_mission_events FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id = mission_id
        AND m.inspector_user_id = (SELECT auth.uid())
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND p.role = 'expert'
            AND p.is_active = true
            AND p.approval_status = 'approved'
            AND COALESCE(p.is_organization_inspector, false) = true
            AND COALESCE(p.is_disciplinary_committee, false) = false
        )
    )
  );

DROP POLICY IF EXISTS inspection_mission_evidence_read_assigned ON public.inspection_mission_evidence;
CREATE POLICY inspection_mission_evidence_read_assigned
  ON public.inspection_mission_evidence FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id = mission_id
        AND m.inspector_user_id = (SELECT auth.uid())
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND p.role = 'expert'
            AND p.is_active = true
            AND p.approval_status = 'approved'
            AND COALESCE(p.is_organization_inspector, false) = true
            AND COALESCE(p.is_disciplinary_committee, false) = false
        )
    )
  );

DROP POLICY IF EXISTS inspection_mission_evidence_storage_read ON storage.objects;
CREATE POLICY inspection_mission_evidence_storage_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'inspection-mission-evidence'
    AND (
      public.current_app_role() IN ('manager','admin')
      OR EXISTS (
        SELECT 1 FROM public.inspection_missions m
        WHERE m.id::text = split_part(name, '/', 1)
          AND m.inspector_user_id = (SELECT auth.uid())
          AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = (SELECT auth.uid())
              AND p.role = 'expert'
              AND p.is_active = true
              AND p.approval_status = 'approved'
              AND COALESCE(p.is_organization_inspector, false) = true
              AND COALESCE(p.is_disciplinary_committee, false) = false
          )
      )
    )
  );

DROP POLICY IF EXISTS inspection_mission_evidence_storage_insert ON storage.objects;
CREATE POLICY inspection_mission_evidence_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'inspection-mission-evidence'
    AND EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id::text = split_part(name, '/', 1)
        AND m.status IN ('تخصیص‌یافته','در حال انجام')
        AND (
          public.current_app_role() IN ('manager','admin')
          OR (
            m.inspector_user_id = (SELECT auth.uid())
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = (SELECT auth.uid())
                AND p.role = 'expert'
                AND p.is_active = true
                AND p.approval_status = 'approved'
                AND COALESCE(p.is_organization_inspector, false) = true
                AND COALESCE(p.is_disciplinary_committee, false) = false
            )
          )
        )
    )
  );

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
  v_is_active_inspector boolean := false;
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

  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'expert'
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND COALESCE(p.is_organization_inspector, false) = true
      AND COALESCE(p.is_disciplinary_committee, false) = false
  ) INTO v_is_active_inspector;

  IF char_length(trim(coalesce(p_note,''))) NOT BETWEEN 5 AND 2000 THEN
    RAISE EXCEPTION 'A mission update note of 5 to 2000 characters is required';
  END IF;

  IF v_old_status = 'تخصیص‌یافته'
     AND p_new_status = 'در حال انجام'
     AND (v_role IN ('manager','admin') OR (auth.uid() = v_inspector AND v_is_active_inspector)) THEN
    UPDATE public.inspection_missions
    SET status = p_new_status, started_at = COALESCE(started_at, now()),
        result_note = trim(p_note), updated_at = now()
    WHERE id = p_mission_id;
  ELSIF v_old_status = 'در حال انجام'
     AND p_new_status = 'انجام شد'
     AND (v_role IN ('manager','admin') OR (auth.uid() = v_inspector AND v_is_active_inspector))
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

REVOKE ALL ON FUNCTION public.transition_inspection_mission(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_inspection_mission(uuid,text,text) TO authenticated;
