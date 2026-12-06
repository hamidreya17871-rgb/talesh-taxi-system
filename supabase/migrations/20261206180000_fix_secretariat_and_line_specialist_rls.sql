-- Preserve distinct specialties when an expert also has a disciplinary-committee flag.
-- Committee-only experts remain excluded from secretariat correspondence.
-- Line/station specialists may manage stations and assignments, but not create taxi lines.

DROP POLICY IF EXISTS staff_insert_letters ON public.letters;
CREATE POLICY staff_insert_letters ON public.letters FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid() AND (
  current_app_role() = 'manager'
  OR (current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  ))
));

DROP POLICY IF EXISTS staff_select_letters ON public.letters;
CREATE POLICY staff_select_letters ON public.letters FOR SELECT TO authenticated
USING (current_app_role() = 'manager' OR (
  current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS staff_update_letters ON public.letters;
CREATE POLICY staff_update_letters ON public.letters FOR UPDATE TO authenticated
USING (current_app_role() = 'manager' OR (
  current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
))
WITH CHECK (current_app_role() = 'manager' OR (
  current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS staff_insert_letter_referrals ON public.letter_referrals;
CREATE POLICY staff_insert_letter_referrals ON public.letter_referrals FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid() AND private.is_active_staff_user(referred_to) AND (
  current_app_role() = 'manager'
  OR (current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  ))
));

DROP POLICY IF EXISTS staff_select_letter_referrals ON public.letter_referrals;
CREATE POLICY staff_select_letter_referrals ON public.letter_referrals FOR SELECT TO authenticated
USING (current_app_role() = 'manager' OR (
  current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS letter_attachments_staff_insert ON public.letter_attachments;
CREATE POLICY letter_attachments_staff_insert ON public.letter_attachments FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id = letter_attachments.letter_id)
  AND (current_app_role() = 'manager' OR (
    current_app_role() = 'expert' AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
        AND p.is_active AND p.approval_status = 'approved'
        AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
    )
  ))
);

DROP POLICY IF EXISTS letter_attachments_staff_select ON public.letter_attachments;
CREATE POLICY letter_attachments_staff_select ON public.letter_attachments FOR SELECT TO authenticated
USING (current_app_role() = 'manager' OR (
  current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS letter_workflow_events_read ON public.letter_workflow_events;
CREATE POLICY letter_workflow_events_read ON public.letter_workflow_events FOR SELECT TO authenticated
USING (
  current_app_role() = 'manager'
  OR actor_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_secretariat_expert)
  OR EXISTS (SELECT 1 FROM public.letter_referrals r WHERE r.id = letter_workflow_events.referral_id
    AND (r.referred_to = auth.uid() OR r.created_by = auth.uid()))
  OR EXISTS (SELECT 1 FROM public.letter_referrals r WHERE r.letter_id = letter_workflow_events.letter_id
    AND (r.referred_to = auth.uid() OR r.created_by = auth.uid()))
);

-- Keep station specialists operational even if they also serve on the committee.
-- Creation of new taxi lines remains restricted to managers and system administrators.
DROP POLICY IF EXISTS taxi_lines_staff_update ON public.taxi_lines;
CREATE POLICY taxi_lines_staff_update ON public.taxi_lines FOR UPDATE TO authenticated
USING (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
))
WITH CHECK (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
));

DROP POLICY IF EXISTS taxi_stations_staff_insert ON public.taxi_stations;
CREATE POLICY taxi_stations_staff_insert ON public.taxi_stations FOR INSERT TO authenticated
WITH CHECK (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
));

DROP POLICY IF EXISTS taxi_stations_staff_update ON public.taxi_stations;
CREATE POLICY taxi_stations_staff_update ON public.taxi_stations FOR UPDATE TO authenticated
USING (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
))
WITH CHECK (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
));

DROP POLICY IF EXISTS driver_line_assignments_staff_insert ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_staff_insert ON public.driver_line_assignments FOR INSERT TO authenticated
WITH CHECK (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
));

DROP POLICY IF EXISTS driver_line_assignments_staff_update ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_staff_update ON public.driver_line_assignments FOR UPDATE TO authenticated
USING (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
))
WITH CHECK (current_app_role() IN ('admin','manager') OR EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
    AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
    AND p.is_line_station_expert
));
