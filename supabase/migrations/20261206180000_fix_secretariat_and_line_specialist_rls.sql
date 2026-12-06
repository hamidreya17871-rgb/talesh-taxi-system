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
USING (current_app_role() = 'manager' OR (deleted_at IS NULL AND
  current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS staff_update_letters ON public.letters;
CREATE POLICY staff_update_letters ON public.letters FOR UPDATE TO authenticated
USING (current_app_role() = 'manager' OR (
  deleted_at IS NULL AND current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
))
WITH CHECK (current_app_role() = 'manager' OR (
  deleted_at IS NULL AND current_app_role() = 'expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS staff_insert_letter_referrals ON public.letter_referrals;
CREATE POLICY staff_insert_letter_referrals ON public.letter_referrals FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid() AND private.is_active_staff_user(referred_to)
  AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_referrals.letter_id AND l.deleted_at IS NULL) AND (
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
  current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_referrals.letter_id AND l.deleted_at IS NULL) AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS letter_attachments_staff_insert ON public.letter_attachments;
CREATE POLICY letter_attachments_staff_insert ON public.letter_attachments FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid()
  AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id = letter_attachments.letter_id AND l.deleted_at IS NULL)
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
  current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_attachments.letter_id AND l.deleted_at IS NULL) AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()
      AND p.is_active AND p.approval_status = 'approved'
      AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee,false))
  )
));

DROP POLICY IF EXISTS letter_workflow_events_read ON public.letter_workflow_events;
CREATE POLICY letter_workflow_events_read ON public.letter_workflow_events FOR SELECT TO authenticated
USING (
  current_app_role() = 'manager'
  OR (
    EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_workflow_events.letter_id AND l.deleted_at IS NULL)
    AND (
      actor_id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
        AND p.role='expert' AND p.is_active AND p.approval_status='approved'
        AND p.is_secretariat_expert)
      OR EXISTS (SELECT 1 FROM public.letter_referrals r WHERE r.id=letter_workflow_events.referral_id
        AND (r.referred_to=auth.uid() OR r.created_by=auth.uid()))
      OR EXISTS (SELECT 1 FROM public.letter_referrals r WHERE r.letter_id=letter_workflow_events.letter_id
        AND (r.referred_to=auth.uid() OR r.created_by=auth.uid()))
    )
  )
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


-- Preserve each specialty as an independent permission. A committee flag must not
-- revoke permissions explicitly granted by another active specialty.
-- Admins receive operational letter access, but permanent deletion remains in
-- the dedicated manager/admin server workflow.

CREATE POLICY system_admin_read_letters ON public.letters
FOR SELECT TO authenticated USING (public.is_system_admin());
CREATE POLICY system_admin_insert_letters ON public.letters
FOR INSERT TO authenticated WITH CHECK (public.is_system_admin() AND created_by = auth.uid());
CREATE POLICY system_admin_update_letters ON public.letters
FOR UPDATE TO authenticated USING (public.is_system_admin())
WITH CHECK (public.is_system_admin());

CREATE POLICY secretariat_specialty_insert_letters ON public.letters
FOR INSERT TO authenticated WITH CHECK (
  created_by = auth.uid() AND current_app_role() = 'expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_read_letters ON public.letters
FOR SELECT TO authenticated USING (
  deleted_at IS NULL AND current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_update_letters ON public.letters
FOR UPDATE TO authenticated USING (
  deleted_at IS NULL AND current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
) WITH CHECK (
  deleted_at IS NULL AND current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);

CREATE POLICY system_admin_read_letter_referrals ON public.letter_referrals
FOR SELECT TO authenticated USING (public.is_system_admin());
CREATE POLICY system_admin_insert_letter_referrals ON public.letter_referrals
FOR INSERT TO authenticated WITH CHECK (public.is_system_admin() AND created_by=auth.uid() AND action <> 'signature');
CREATE POLICY system_admin_update_letter_referrals ON public.letter_referrals
FOR UPDATE TO authenticated USING (public.is_system_admin() AND action <> 'signature')
WITH CHECK (public.is_system_admin() AND action <> 'signature');
CREATE POLICY secretariat_specialty_insert_letter_referrals ON public.letter_referrals
FOR INSERT TO authenticated WITH CHECK (
  created_by=auth.uid() AND private.is_active_staff_user(referred_to)
  AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_referrals.letter_id AND l.deleted_at IS NULL)
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_read_letter_referrals ON public.letter_referrals
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_referrals.letter_id AND l.deleted_at IS NULL)
  AND current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY system_admin_read_all_letter_referrals ON public.letter_referrals
FOR SELECT TO authenticated USING (public.is_system_admin());

CREATE POLICY system_admin_read_letter_workflow_events ON public.letter_workflow_events
FOR SELECT TO authenticated USING (public.is_system_admin());
CREATE POLICY secretariat_specialty_read_letter_workflow_events ON public.letter_workflow_events
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_workflow_events.letter_id AND l.deleted_at IS NULL)
  AND current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);

CREATE POLICY system_admin_read_letter_attachments ON public.letter_attachments
FOR SELECT TO authenticated USING (public.is_system_admin());
CREATE POLICY system_admin_insert_letter_attachments ON public.letter_attachments
FOR INSERT TO authenticated WITH CHECK (public.is_system_admin() AND created_by=auth.uid());
CREATE POLICY secretariat_specialty_read_letter_attachments ON public.letter_attachments
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_attachments.letter_id AND l.deleted_at IS NULL)
  AND current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_insert_letter_attachments ON public.letter_attachments
FOR INSERT TO authenticated WITH CHECK (
  created_by=auth.uid() AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
  AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_attachments.letter_id AND l.deleted_at IS NULL)
);

CREATE POLICY system_admin_read_letter_audit_log ON public.letter_audit_log
FOR SELECT TO authenticated USING (public.is_system_admin());
CREATE POLICY secretariat_specialty_read_letter_audit_log ON public.letter_audit_log
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_audit_log.letter_id AND l.deleted_at IS NULL)
  AND current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);

-- Staff lists used by the archive need driver and vehicle labels. Secretariat
-- experts may read those records; line specialists get names only via RPC below.
CREATE POLICY operational_specialty_read_drivers ON public.drivers
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_organization_inspector OR p.is_license_expert))
);
CREATE POLICY operational_specialty_read_vehicles ON public.vehicles
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_organization_inspector OR p.is_license_expert))
);

CREATE POLICY secretariat_specialty_read_archive_documents ON public.archive_documents
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_insert_archive_documents ON public.archive_documents
FOR INSERT TO authenticated WITH CHECK (
  uploaded_by=auth.uid() AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_archive_documents ON public.archive_documents
FOR UPDATE TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
) WITH CHECK (
  archived_at IS NOT NULL AND archived_by=auth.uid()
  AND current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_read_archive_audit_log ON public.archive_document_audit_log
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);

CREATE OR REPLACE FUNCTION public.restore_archive_document(p_document_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_category text;
  v_archived_at timestamptz;
  v_committee_only boolean;
  v_secretariat boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501';
  END IF;
  SELECT p.role, COALESCE(p.is_disciplinary_committee,false),
         COALESCE(p.is_secretariat_expert,false)
    INTO v_role, v_committee_only, v_secretariat
  FROM public.profiles p
  WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved';
  IF NOT FOUND OR v_role NOT IN ('manager','expert','admin') THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501';
  END IF;
  SELECT d.category,d.archived_at INTO v_category,v_archived_at
  FROM public.archive_documents d WHERE d.id=p_document_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'مدرک بایگانی پیدا نشد.'; END IF;
  IF v_role='expert' AND v_committee_only AND NOT v_secretariat AND v_category<>'committee' THEN
    RAISE EXCEPTION 'کارشناس صرفاً کمیته فقط مجاز به بازیابی اسناد کمیته است.' USING ERRCODE='42501';
  END IF;
  IF v_archived_at IS NULL THEN RAISE EXCEPTION 'مدرک در حال حاضر فعال است.'; END IF;
  UPDATE public.archive_documents SET archived_at=NULL,archived_by=NULL WHERE id=p_document_id;
  RETURN true;
END;
$$;

-- Staff can read approved active assignment names without receiving unrelated
-- driver PII through a direct SELECT on public.drivers.
CREATE OR REPLACE FUNCTION public.list_line_assignment_drivers()
RETURNS TABLE(id uuid, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_role text;
BEGIN
  SELECT p.role INTO v_role FROM public.profiles p
  WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved';
  IF auth.uid() IS NULL OR v_role NOT IN ('admin','manager','expert') THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT d.id,d.name FROM public.drivers d
    WHERE NULLIF(btrim(d.name),'') IS NOT NULL
    ORDER BY d.name;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_line_assignment_records()
RETURNS TABLE(id uuid, driver_id uuid, line_id uuid, driver_name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_role text;
BEGIN
  SELECT p.role INTO v_role FROM public.profiles p
  WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved';
  IF auth.uid() IS NULL OR v_role NOT IN ('admin','manager','expert') THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT a.id,a.driver_id,a.line_id,d.name
    FROM public.driver_line_assignments a
    JOIN public.drivers d ON d.id=a.driver_id
    WHERE a.is_active=true
    ORDER BY d.name;
END;
$$;

REVOKE ALL ON FUNCTION public.list_line_assignment_drivers() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_line_assignment_records() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_line_assignment_drivers() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_line_assignment_records() TO authenticated;

-- Keep message, reminder, leave and template areas available to experts who
-- have a real operational specialty, while committee-only accounts stay isolated.
CREATE POLICY operational_specialty_read_driver_messages ON public.driver_messages
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);
CREATE POLICY operational_specialty_insert_driver_messages ON public.driver_messages
FOR INSERT TO authenticated WITH CHECK (
  current_app_role()='expert' AND sender_id=auth.uid()
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved'
    AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);

CREATE POLICY operational_specialty_read_reminders ON public.reminders
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);
CREATE POLICY operational_specialty_insert_reminders ON public.reminders
FOR INSERT TO authenticated WITH CHECK (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);
CREATE POLICY operational_specialty_update_reminders ON public.reminders
FOR UPDATE TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
) WITH CHECK (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);
CREATE POLICY operational_specialty_delete_reminders ON public.reminders
FOR DELETE TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);

CREATE POLICY operational_specialty_read_leave_requests ON public.leave_requests
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);
CREATE POLICY operational_specialty_review_leave_requests ON public.leave_requests
FOR UPDATE TO authenticated USING (
  status='pending' AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved'
    AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
) WITH CHECK (
  status IN ('approved','rejected') AND reviewed_by=auth.uid()
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved'
    AND (p.is_secretariat_expert OR p.is_line_station_expert OR p.is_organization_inspector OR p.is_license_expert))
);

CREATE POLICY secretariat_specialty_read_letter_minute_templates ON public.letter_minute_templates
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_insert_letter_minute_templates ON public.letter_minute_templates
FOR INSERT TO authenticated WITH CHECK (
  created_by=auth.uid() AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_update_letter_minute_templates ON public.letter_minute_templates
FOR UPDATE TO authenticated USING (
  (created_by=auth.uid() OR current_app_role()='manager')
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
) WITH CHECK (
  (created_by=auth.uid() OR current_app_role()='manager')
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_delete_letter_minute_templates ON public.letter_minute_templates
FOR DELETE TO authenticated USING (
  (created_by=auth.uid() OR current_app_role()='manager')
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);

-- License specialists retain license-specific access even if a committee flag is also set.
CREATE POLICY license_specialty_read_licenses ON public.licenses
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_license_expert)
);
CREATE POLICY license_specialty_insert_licenses ON public.licenses
FOR INSERT TO authenticated WITH CHECK (
  issued_by=auth.uid() AND permit_status='draft' AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_license_expert)
  AND EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id=licenses.vehicle_id AND v.driver_id=licenses.driver_id)
);
CREATE POLICY license_specialty_update_licenses ON public.licenses
FOR UPDATE TO authenticated USING (
  permit_status IN ('draft','rejected') AND issued_by=auth.uid()
  AND current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_license_expert)
) WITH CHECK (
  permit_status IN ('draft','rejected') AND issued_by=auth.uid()
  AND current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_license_expert)
);
CREATE POLICY license_specialty_read_renewal_letters ON public.permit_renewal_letters
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_license_expert)
);

-- Organization inspectors retain their inspection actions when they also sit on the committee.
CREATE POLICY organization_inspector_add_in_person_report ON public.line_violation_reports
FOR INSERT TO authenticated WITH CHECK (
  report_source='گزارش حضوری' AND reporter_user_id=auth.uid()
  AND reporter_driver_id IS NULL AND status='در حال بررسی'
  AND reviewed_by=auth.uid() AND reviewed_at IS NOT NULL
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_read_report_events ON public.line_violation_report_events
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id=line_violation_report_events.report_id)
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_read_report_evidence ON public.line_violation_report_evidence
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id=line_violation_report_evidence.report_id)
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_read_report_documents ON public.line_violation_report_documents
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id=line_violation_report_documents.report_id)
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);


-- Update privileged workflow RPCs so a committee flag does not cancel a separately approved secretariat specialty.
CREATE OR REPLACE FUNCTION public.assign_driver_letter_to_expert(p_request_id uuid, p_expert_id uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_role text; v_is_secretariat boolean; v_is_committee boolean; v_request public.driver_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501'; END IF;
  SELECT role,is_secretariat_expert,is_disciplinary_committee INTO v_role,v_is_secretariat,v_is_committee
  FROM public.profiles WHERE user_id=auth.uid() AND is_active=true AND approval_status='approved';
  IF NOT FOUND OR NOT (v_role IN ('manager','admin') OR (v_role='expert' AND COALESCE(v_is_secretariat,false))) THEN
    RAISE EXCEPTION 'فقط مدیر یا کارشناس دبیرخانه مجاز به ارجاع نامه راننده است.' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM public.driver_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.request_kind <> 'letter' THEN RAISE EXCEPTION 'نامه راننده پیدا نشد.' USING ERRCODE='23514'; END IF;
  IF v_request.status NOT IN ('pending','in_review') THEN RAISE EXCEPTION 'وضعیت فعلی نامه قابل ارجاع نیست.' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id=p_expert_id AND role='expert' AND is_active=true AND approval_status='approved' AND (COALESCE(is_disciplinary_committee,false)=false OR COALESCE(is_secretariat_expert,false)=true)) THEN
    RAISE EXCEPTION 'کارشناس فعال و مجاز انتخاب نشده است.' USING ERRCODE='23514';
  END IF;
  UPDATE public.driver_requests SET status='in_review', referred_to=p_expert_id, referred_by=auth.uid(),
    referred_at=now(), referral_note=NULLIF(btrim(p_note),''),
    updated_at=now() WHERE id=p_request_id;
  INSERT INTO public.staff_notifications(user_id,notification_type,title,body)
  VALUES(p_expert_id,'driver_letter_referral','نامه راننده جهت بررسی ارجاع شد',
    'نامه شماره پیگیری '||v_request.request_no||' با موضوع «'||v_request.subject||'» برای بررسی به شما ارجاع شد.');
END;
$function$;


CREATE OR REPLACE FUNCTION public.complete_letter_referral(p_referral_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_role text;
  v_is_secretariat boolean;
  v_is_committee boolean;
  v_referral public.letter_referrals%ROWTYPE;
  v_direction text;
  v_letter_status text;
  v_manager_id uuid;
  v_manager_count integer;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee
    INTO v_role, v_is_secretariat, v_is_committee
  FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.is_active = true AND p.approval_status = 'approved';

  IF NOT FOUND OR v_role NOT IN ('manager', 'admin', 'expert') OR (COALESCE(v_is_committee, false) AND NOT COALESCE(v_is_secretariat, false)) THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT r.* INTO v_referral
  FROM public.letter_referrals r
  WHERE r.id = p_referral_id AND r.status = 'pending' AND r.referred_to = auth.uid()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ارجاع فعال برای این حساب پیدا نشد یا قبلاً تکمیل شده است.' USING ERRCODE = '23514';
  END IF;

  SELECT l.direction, l.status INTO v_direction, v_letter_status
  FROM public.letters l
  WHERE l.id = v_referral.letter_id AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'پرونده نامه پیدا نشد.' USING ERRCODE = '23514';
  END IF;

  IF v_referral.action = 'signature' AND v_direction = 'outgoing' THEN
    RAISE EXCEPTION 'ارجاع امضاء فقط پس از ثبت امضای واقعی مدیر تکمیل می‌شود.' USING ERRCODE = '23514';
  END IF;

  IF v_referral.action = 'review' AND v_direction = 'outgoing' THEN
    IF v_role <> 'expert' OR NOT COALESCE(v_is_secretariat, false) THEN
      RAISE EXCEPTION 'تکمیل بررسی نامه خروجی فقط توسط کارشناس دبیرخانه مجاز است.' USING ERRCODE = '42501';
    END IF;
    IF v_letter_status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا') THEN
      RAISE EXCEPTION 'وضعیت نامه برای ارسال به مدیر جهت امضاء معتبر نیست.' USING ERRCODE = '23514';
    END IF;

    SELECT count(*) INTO v_manager_count
    FROM public.profiles p
    WHERE p.role = 'manager' AND p.is_active = true AND p.approval_status = 'approved'
      AND p.signature_data_url IS NOT NULL AND length(p.signature_data_url) > 0;

    IF v_manager_count <> 1 THEN
      RAISE EXCEPTION 'برای ادامه گردش، باید دقیقاً یک مدیر فعال با امضای ثبت‌شده وجود داشته باشد.' USING ERRCODE = '23514';
    END IF;

    SELECT p.user_id INTO v_manager_id
    FROM public.profiles p
    WHERE p.role = 'manager' AND p.is_active = true AND p.approval_status = 'approved'
      AND p.signature_data_url IS NOT NULL AND length(p.signature_data_url) > 0
    ORDER BY p.created_at ASC
    LIMIT 1;

    UPDATE public.letters
    SET status = 'در انتظار تأیید مدیر', expert_reviewed_by = auth.uid(), expert_reviewed_at = v_now
    WHERE id = v_referral.letter_id;
  END IF;

  UPDATE public.letter_referrals
  SET status = 'done', completed_by = auth.uid(), completed_at = v_now
  WHERE id = v_referral.id AND status = 'pending';

  IF v_referral.action = 'review' AND v_direction = 'outgoing' THEN
    INSERT INTO public.letter_referrals (letter_id, referred_to, action, note, created_by)
    VALUES (v_referral.letter_id, v_manager_id, 'signature',
      'بررسی کارشناسی تکمیل شد؛ جهت تأیید و امضای مدیر ارجاع شد.', auth.uid());
  END IF;
END;
$function$;


CREATE OR REPLACE FUNCTION public.create_letter_referral(p_letter_id uuid, p_referred_to uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_referral_id uuid;
  v_actor_role text;
  v_actor_secretariat boolean;
  v_actor_committee boolean;
  v_target_role text;
  v_target_secretariat boolean;
  v_target_committee boolean;
  v_target_signature text;
  v_direction text;
  v_status text;
  v_expert_reviewed_at timestamptz;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee
    INTO v_actor_role, v_actor_secretariat, v_actor_committee
  FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.is_active = true AND p.approval_status = 'approved';

  IF NOT FOUND OR v_actor_role NOT IN ('manager', 'admin', 'expert') OR (COALESCE(v_actor_committee, false) AND NOT COALESCE(v_actor_secretariat, false)) THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('review', 'follow-up', 'signature') THEN
    RAISE EXCEPTION 'نوع ارجاع معتبر نیست.' USING ERRCODE = '22023';
  END IF;
  IF p_note IS NOT NULL AND length(p_note) > 2000 THEN
    RAISE EXCEPTION 'توضیح ارجاع بیش از حد مجاز است.' USING ERRCODE = '22023';
  END IF;
  IF p_referred_to IS NULL OR p_referred_to = auth.uid() THEN
    RAISE EXCEPTION 'گیرنده ارجاع را به‌درستی انتخاب کنید.' USING ERRCODE = '23514';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee, p.signature_data_url
    INTO v_target_role, v_target_secretariat, v_target_committee, v_target_signature
  FROM public.profiles p
  WHERE p.user_id = p_referred_to AND p.role IN ('manager', 'expert')
    AND p.is_active = true AND p.approval_status = 'approved';

  IF NOT FOUND OR (COALESCE(v_target_committee, false) AND NOT COALESCE(v_target_secretariat, false)) THEN
    RAISE EXCEPTION 'گیرنده ارجاع فعال و مجاز نیست.' USING ERRCODE = '23514';
  END IF;

  SELECT l.direction, l.status, l.expert_reviewed_at
    INTO v_direction, v_status, v_expert_reviewed_at
  FROM public.letters l
  WHERE l.id = p_letter_id AND l.deleted_at IS NULL
    AND l.status NOT IN ('امضا شده', 'مختومه')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه پیدا نشد، بایگانی شده یا امکان ارجاع ندارد.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing' AND v_status IN ('صادر شده', 'در انتظار پاسخ') AND p_action <> 'follow-up' THEN
    RAISE EXCEPTION 'پس از صدور نامه، فقط ارجاع برای پیگیری مجاز است.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing' AND p_action = 'signature' THEN
    IF v_actor_role <> 'expert' OR NOT COALESCE(v_actor_secretariat, false) OR (COALESCE(v_actor_committee, false) AND NOT COALESCE(v_actor_secretariat, false)) THEN
      RAISE EXCEPTION 'فقط کارشناس دبیرخانه می‌تواند نامه را برای امضای مدیر ارسال کند.' USING ERRCODE = '42501';
    END IF;
    IF v_target_role <> 'manager' OR v_target_signature IS NULL OR length(v_target_signature) = 0 THEN
      RAISE EXCEPTION 'مدیر گیرنده باید حساب فعال و امضای ثبت‌شده داشته باشد.' USING ERRCODE = '23514';
    END IF;
    IF v_expert_reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'بررسی کارشناسی این نامه قبلاً ثبت شده است.' USING ERRCODE = '23514';
    END IF;
    IF v_status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا') THEN
      RAISE EXCEPTION 'وضعیت فعلی نامه برای ارسال به مدیر جهت امضاء معتبر نیست.' USING ERRCODE = '23514';
    END IF;
  ELSIF v_direction = 'outgoing' AND p_action = 'review' THEN
    IF v_target_role <> 'expert' OR NOT COALESCE(v_target_secretariat, false) THEN
      RAISE EXCEPTION 'برای بررسی نامه خروجی باید کارشناس فعال دبیرخانه انتخاب شود.' USING ERRCODE = '23514';
    END IF;
    IF v_status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس') THEN
      RAISE EXCEPTION 'وضعیت فعلی نامه برای ارجاع بررسی کارشناسی معتبر نیست.' USING ERRCODE = '23514';
    END IF;
  END IF;

  INSERT INTO public.letter_referrals (letter_id, referred_to, action, note, created_by)
  VALUES (p_letter_id, p_referred_to, p_action, NULLIF(btrim(p_note), ''), auth.uid())
  RETURNING id INTO v_referral_id;

  IF v_direction = 'outgoing' AND p_action = 'signature' THEN
    UPDATE public.letters
    SET status = 'در انتظار تأیید مدیر', expert_reviewed_by = auth.uid(), expert_reviewed_at = v_now
    WHERE id = p_letter_id;
  ELSIF v_direction = 'outgoing' AND p_action = 'review' AND v_status = 'ثبت شده' THEN
    UPDATE public.letters SET status = 'در حال بررسی' WHERE id = p_letter_id;
  ELSIF v_direction <> 'outgoing' THEN
    UPDATE public.letters SET status = 'ارجاع شده' WHERE id = p_letter_id;
  END IF;

  RETURN v_referral_id;
END;
$function$;


CREATE OR REPLACE FUNCTION public.submit_outgoing_letter_to_manager(p_letter_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor_role text;
  v_is_secretariat boolean;
  v_is_committee boolean;
  v_letter public.letters%ROWTYPE;
  v_manager_id uuid;
  v_manager_count integer;
  v_referral_id uuid;
  v_existing_target uuid;
  v_now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role, p.is_secretariat_expert, p.is_disciplinary_committee
    INTO v_actor_role, v_is_secretariat, v_is_committee
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF NOT FOUND OR v_actor_role <> 'expert'
     OR NOT COALESCE(v_is_secretariat, false)
     OR (COALESCE(v_is_committee, false) AND NOT COALESCE(v_is_secretariat, false)) THEN
    RAISE EXCEPTION 'فقط کارشناس فعال دبیرخانه مجاز به ارجاع نامه برای امضای مدیر است.'
      USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_manager_count
  FROM public.profiles p
  WHERE p.role = 'manager'
    AND p.is_active = true
    AND p.approval_status = 'approved'
    AND p.signature_data_url IS NOT NULL
    AND length(p.signature_data_url) > 0;

  IF v_manager_count <> 1 THEN
    RAISE EXCEPTION 'برای ادامه گردش باید دقیقاً یک مدیر فعال با امضای ثبت‌شده وجود داشته باشد.'
      USING ERRCODE = '23514';
  END IF;

  SELECT p.user_id INTO v_manager_id
  FROM public.profiles p
  WHERE p.role = 'manager'
    AND p.is_active = true
    AND p.approval_status = 'approved'
    AND p.signature_data_url IS NOT NULL
    AND length(p.signature_data_url) > 0
  ORDER BY p.created_at ASC
  LIMIT 1;

  SELECT l.* INTO v_letter
  FROM public.letters l
  WHERE l.id = p_letter_id AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND OR v_letter.direction <> 'outgoing' THEN
    RAISE EXCEPTION 'نامه خروجی فعال پیدا نشد.' USING ERRCODE = '23514';
  END IF;

  IF v_letter.status IN ('امضا شده', 'صادر شده', 'در انتظار پاسخ', 'مختومه') THEN
    RAISE EXCEPTION 'این نامه قبلاً امضاء یا صادر شده و امکان ارجاع مجدد ندارد.'
      USING ERRCODE = '23514';
  END IF;

  IF v_letter.expert_reviewed_at IS NOT NULL THEN
    IF v_letter.status <> 'در انتظار تأیید مدیر' THEN
      RAISE EXCEPTION 'وضعیت نامه با سابقه بررسی کارشناسی سازگار نیست؛ پرونده باید توسط مدیر سامانه بررسی شود.'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    IF v_letter.status NOT IN ('ثبت شده', 'در حال بررسی', 'در انتظار بررسی کارشناس', 'در انتظار امضا') THEN
      RAISE EXCEPTION 'وضعیت فعلی نامه برای ارجاع به مدیر معتبر نیست.'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.letters
    SET status = 'در انتظار تأیید مدیر',
        expert_reviewed_by = auth.uid(),
        expert_reviewed_at = v_now
    WHERE id = p_letter_id;
  END IF;

  SELECT r.id, r.referred_to
    INTO v_referral_id, v_existing_target
  FROM public.letter_referrals r
  WHERE r.letter_id = p_letter_id
    AND r.action = 'signature'
    AND r.status = 'pending'
  ORDER BY r.created_at DESC
  LIMIT 1;

  IF v_referral_id IS NOT NULL THEN
    IF v_existing_target <> v_manager_id THEN
      RAISE EXCEPTION 'برای این نامه ارجاع امضای فعال دیگری وجود دارد؛ ابتدا همان ارجاع تعیین تکلیف شود.'
        USING ERRCODE = '23514';
    END IF;
    RETURN v_referral_id;
  END IF;

  INSERT INTO public.letter_referrals
    (letter_id, referred_to, action, note, created_by)
  VALUES
    (p_letter_id, v_manager_id, 'signature',
     'بررسی کارشناسی ثبت شد؛ جهت تأیید و امضای نهایی مدیر سازمان ارجاع شد.', auth.uid())
  RETURNING id INTO v_referral_id;

  RETURN v_referral_id;
END;
$function$;



-- Manager and system administrator access to reusable secretariat templates.
CREATE POLICY system_admin_read_letter_minute_templates ON public.letter_minute_templates
FOR SELECT TO authenticated USING (public.is_system_admin());
CREATE POLICY system_admin_insert_letter_minute_templates ON public.letter_minute_templates
FOR INSERT TO authenticated WITH CHECK (public.is_system_admin() AND created_by=auth.uid());
CREATE POLICY system_admin_update_letter_minute_templates ON public.letter_minute_templates
FOR UPDATE TO authenticated USING (public.is_system_admin())
WITH CHECK (public.is_system_admin());
CREATE POLICY system_admin_delete_letter_minute_templates ON public.letter_minute_templates
FOR DELETE TO authenticated USING (public.is_system_admin());

-- License experts retain ownership of their draft/rejected permits even if they also
-- have a committee specialty. Existing manager/system-admin rules are unchanged.
CREATE POLICY license_specialty_delete_own_drafts ON public.licenses
FOR DELETE TO authenticated USING (
  permit_status IN ('draft','rejected') AND issued_by=auth.uid()
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_license_expert)
);

-- Organization-inspector specialists can manage the in-person report evidence
-- attached to reports still in the inspection stage.
CREATE POLICY organization_inspector_delete_in_person_reports ON public.line_violation_reports
FOR DELETE TO authenticated USING (
  report_source='گزارش حضوری' AND status='در حال بررسی'
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_soft_remove_in_person_reports ON public.line_violation_reports
FOR UPDATE TO authenticated USING (
  report_source='گزارش حضوری' AND status='در حال بررسی'
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
) WITH CHECK (
  report_source='گزارش حضوری' AND status='حذف‌شده'
  AND reviewed_by=auth.uid() AND reviewed_at IS NOT NULL
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_upload_in_person_report_documents ON public.line_violation_report_documents
FOR INSERT TO authenticated WITH CHECK (
  uploaded_by=auth.uid()
  AND EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id=line_violation_report_documents.report_id
      AND r.report_source='گزارش حضوری' AND r.status='در حال بررسی')
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_edit_in_person_report_documents ON public.line_violation_report_documents
FOR UPDATE TO authenticated USING (
  EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id=line_violation_report_documents.report_id
      AND r.report_source='گزارش حضوری' AND r.status='در حال بررسی')
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id=line_violation_report_documents.report_id
      AND r.report_source='گزارش حضوری' AND r.status='در حال بررسی')
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_delete_in_person_report_documents ON public.line_violation_report_documents
FOR DELETE TO authenticated USING (
  EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id=line_violation_report_documents.report_id
      AND r.report_source='گزارش حضوری' AND r.status='در حال بررسی')
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_organization_inspector)
);

-- Permit-creation and renewal RPCs use the license specialty itself, not the
-- absence of an unrelated committee flag.
CREATE OR REPLACE FUNCTION public.submit_permit_renewal_for_manager(p_letter_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.role='expert'
      AND p.is_active AND p.approval_status='approved'
      AND p.is_license_expert
  ) THEN RAISE EXCEPTION 'license_expert_required' USING ERRCODE='42501'; END IF;

  UPDATE public.permit_renewal_letters
     SET status='pending_manager', submitted_at=now()
   WHERE id=p_letter_id AND created_by=auth.uid() AND status='draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'renewal_not_submittable'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_taxi_permit_for_approval(p_license_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_license public.licenses%ROWTYPE; v_is_admin boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'license_expert_required' USING ERRCODE='42501'; END IF;
  SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='admin' AND p.is_active AND p.approval_status='approved') INTO v_is_admin;
  IF NOT v_is_admin AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_license_expert) THEN
    RAISE EXCEPTION 'license_expert_required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_license FROM public.licenses WHERE id=p_license_id FOR UPDATE;
  IF NOT FOUND OR (NOT v_is_admin AND v_license.issued_by IS DISTINCT FROM auth.uid())
     OR v_license.permit_status NOT IN ('draft','rejected')
     OR NOT EXISTS(SELECT 1 FROM public.vehicles v
       WHERE v.id=v_license.vehicle_id AND v.driver_id=v_license.driver_id) THEN
    RAISE EXCEPTION 'permit_not_submittable';
  END IF;
  UPDATE public.licenses
     SET permit_status='submitted',status='در انتظار تأیید مدیر',submitted_at=now(),
         rejection_reason=NULL,rejected_by=NULL,rejected_at=NULL,
         workflow_history=workflow_history||jsonb_build_array(
           jsonb_build_object('action','submitted','at',now(),'actor_id',auth.uid()))
   WHERE id=p_license_id;
END;
$$;


-- Storage access follows the same specialty-specific scope as archive/report metadata.
CREATE POLICY secretariat_specialty_read_archive_files ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id='archive-documents'
  AND (storage.foldername(name))[1] IN ('driver','vehicle','ownership_transfer','inspection','committee','other')
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_upload_archive_files ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id='archive-documents'
  AND (storage.foldername(name))[1] IN ('driver','vehicle','ownership_transfer','inspection','committee','other')
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_secretariat_expert)
);
CREATE POLICY organization_inspector_read_line_evidence_files ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id='line-report-evidence'
  AND EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id::text=(storage.foldername(name))[1])
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_read_in_person_case_files ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id='disciplinary-case-documents'
  AND EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id::text=(storage.foldername(name))[1]
      AND r.report_source='گزارش حضوری' AND r.status='در حال بررسی')
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_upload_in_person_case_files ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id='disciplinary-case-documents'
  AND EXISTS (SELECT 1 FROM public.line_violation_reports r
    WHERE r.id::text=(storage.foldername(name))[1]
      AND r.report_source='گزارش حضوری' AND r.status='در حال بررسی')
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_organization_inspector)
);
CREATE POLICY organization_inspector_delete_in_person_case_files ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id='disciplinary-case-documents'
  AND EXISTS (SELECT 1 FROM public.line_violation_report_documents d
    JOIN public.line_violation_reports r ON r.id=d.report_id
    WHERE d.file_path=name AND r.report_source='گزارش حضوری'
      AND r.status='در حال بررسی')
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.role='expert' AND p.is_active AND p.approval_status='approved'
    AND p.is_organization_inspector)
);

-- A committee flag does not disable a separately assigned organization-inspector role.
CREATE OR REPLACE FUNCTION public.enforce_line_violation_report_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_role text;
  v_is_committee boolean;
  v_is_inspector boolean;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_role := public.current_app_role();
  SELECT coalesce(p.is_disciplinary_committee, false),
         coalesce(p.is_organization_inspector, false)
    INTO v_is_committee, v_is_inspector
  FROM public.profiles p
  WHERE p.user_id = auth.uid();

  IF OLD.report_source = 'گزارش حضوری'
     AND NEW.status = 'حذف‌شده'
     AND (
       public.is_system_admin()
       OR (OLD.status = 'در حال بررسی' AND (
         v_role = 'manager'
         OR (v_role = 'expert' AND v_is_inspector)
       ))
     ) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Removal of an in-person report must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'ارسال‌شده'
     AND NEW.status = 'دریافت توسط بازرس سازمان'
     AND ((v_role = 'manager') OR (v_role = 'expert' AND (NOT v_is_committee OR v_is_inspector)) OR public.is_system_admin()) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspector receipt must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'دریافت توسط بازرس سازمان'
     AND NEW.status = 'در حال بررسی'
     AND ((v_role = 'manager') OR (v_role = 'expert' AND (NOT v_is_committee OR v_is_inspector)) OR public.is_system_admin()) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspection start must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'در حال بررسی'
     AND NEW.status IN ('در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع')
     AND ((v_role = 'manager') OR (v_role = 'expert' AND (NOT v_is_committee OR v_is_inspector)) OR public.is_system_admin()) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid()
       OR NEW.reviewed_at IS NULL
       OR NEW.settlement_attempted_at IS NULL
       OR length(trim(coalesce(NEW.settlement_note,''))) < 5 THEN
      RAISE EXCEPTION 'A documented settlement attempt by the reviewer is required';
    END IF;
  ELSIF OLD.status = 'در انتظار تأیید سازش توسط مدیر'
     AND NEW.status = 'مختومه'
     AND v_role IN ('manager','admin') THEN
    IF NEW.settlement_approved_by IS DISTINCT FROM auth.uid()
       OR NEW.settlement_approved_at IS NULL
       OR length(trim(coalesce(NEW.settlement_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager settlement approval and order are required';
    END IF;
  ELSIF OLD.status = 'در انتظار دستور مدیر برای ارجاع'
     AND NEW.status = 'ارجاع به کمیته انضباطی'
     AND v_role IN ('manager','admin') THEN
    IF NEW.referral_order_by IS DISTINCT FROM auth.uid()
       OR NEW.referral_order_at IS NULL
       OR length(trim(coalesce(NEW.referral_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager referral order is required';
    END IF;
  ELSIF OLD.status = 'ارجاع به کمیته انضباطی'
     AND NEW.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND (public.is_system_admin() OR (v_role = 'expert' AND v_is_committee)) THEN
    IF NEW.committee_decided_by IS DISTINCT FROM auth.uid()
       OR NEW.committee_decided_at IS NULL
       OR NEW.committee_decision IS NULL THEN
      RAISE EXCEPTION 'A committee member or system administrator must issue and sign the verdict';
    END IF;
  ELSIF OLD.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND NEW.status = 'تأیید نهایی رأی'
     AND v_role IN ('manager','admin') THEN
    IF NEW.verdict_approved_by IS DISTINCT FROM auth.uid()
       OR NEW.verdict_approved_at IS NULL
       OR length(trim(coalesce(NEW.verdict_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager verdict approval and execution order are required';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid or unauthorized report status transition: % -> %', OLD.status, NEW.status;
  END IF;

  RETURN NEW;
END;
$function$;


-- A committee flag does not disable a separately assigned license-expert role.
CREATE OR REPLACE FUNCTION public.create_permit_renewal_draft(p_permit_id uuid, p_new_permit_number text, p_subject text, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_permit public.licenses%ROWTYPE;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'expert'
      AND p.is_active AND p.approval_status = 'approved'
      AND p.is_license_expert
  ) THEN RAISE EXCEPTION 'license_expert_required'; END IF;

  IF char_length(btrim(coalesce(p_new_permit_number,''))) NOT BETWEEN 1 AND 100
     OR char_length(btrim(coalesce(p_subject,''))) NOT BETWEEN 1 AND 250
     OR char_length(btrim(coalesce(p_body,''))) NOT BETWEEN 1 AND 12000
     OR position('{{NEW_EXPIRY}}' in coalesce(p_body,'')) = 0 THEN
    RAISE EXCEPTION 'renewal_fields_invalid';
  END IF;

  SELECT * INTO v_permit FROM public.licenses
   WHERE id = p_permit_id AND permit_status = 'approved'
     AND expires_on IS NOT NULL AND driver_id IS NOT NULL
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'approved_permit_required'; END IF;
  IF v_permit.expires_on > (now() AT TIME ZONE 'Asia/Tehran')::date THEN
    RAISE EXCEPTION 'permit_not_expired';
  END IF;

  INSERT INTO public.permit_renewal_letters (
    permit_id, driver_id, previous_permit_number, previous_expires_on,
    renewed_permit_number, subject, body, status, created_by
  ) VALUES (
    v_permit.id, v_permit.driver_id, v_permit.number, v_permit.expires_on,
    btrim(p_new_permit_number), btrim(p_subject), btrim(p_body), 'draft', auth.uid()
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;


CREATE OR REPLACE FUNCTION public.list_line_assignment_drivers()
RETURNS TABLE(id uuid, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_role text; v_allowed boolean;
BEGIN
  SELECT p.role,
    (NOT COALESCE(p.is_disciplinary_committee,false)
      OR COALESCE(p.is_secretariat_expert,false)
      OR COALESCE(p.is_line_station_expert,false)
      OR COALESCE(p.is_organization_inspector,false)
      OR COALESCE(p.is_license_expert,false))
  INTO v_role,v_allowed
  FROM public.profiles p
  WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved';
  IF auth.uid() IS NULL OR v_role NOT IN ('admin','manager','expert') OR NOT COALESCE(v_allowed,false) THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT d.id,d.name FROM public.drivers d
    WHERE NULLIF(btrim(d.name),'') IS NOT NULL ORDER BY d.name;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_line_assignment_records()
RETURNS TABLE(id uuid, driver_id uuid, line_id uuid, driver_name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_role text; v_allowed boolean;
BEGIN
  SELECT p.role,
    (NOT COALESCE(p.is_disciplinary_committee,false)
      OR COALESCE(p.is_secretariat_expert,false)
      OR COALESCE(p.is_line_station_expert,false)
      OR COALESCE(p.is_organization_inspector,false)
      OR COALESCE(p.is_license_expert,false))
  INTO v_role,v_allowed
  FROM public.profiles p
  WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved';
  IF auth.uid() IS NULL OR v_role NOT IN ('admin','manager','expert') OR NOT COALESCE(v_allowed,false) THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
    SELECT a.id,a.driver_id,a.line_id,d.name
    FROM public.driver_line_assignments a
    JOIN public.drivers d ON d.id=a.driver_id
    WHERE a.is_active=true ORDER BY d.name;
END;
$$;
REVOKE ALL ON FUNCTION public.list_line_assignment_drivers() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_line_assignment_records() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_line_assignment_drivers() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_line_assignment_records() TO authenticated;


-- Complete the license-renewal draft flow for license specialists with multiple specialties.
CREATE OR REPLACE FUNCTION public.create_permit_renewal_draft(p_permit_id uuid, p_new_permit_number text, p_subject text, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_permit public.licenses%ROWTYPE;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'expert'
      AND p.is_active AND p.approval_status = 'approved'
      AND p.is_license_expert
  ) THEN RAISE EXCEPTION 'license_expert_required'; END IF;

  IF char_length(btrim(coalesce(p_new_permit_number,''))) NOT BETWEEN 1 AND 100
     OR char_length(btrim(coalesce(p_subject,''))) NOT BETWEEN 1 AND 250
     OR char_length(btrim(coalesce(p_body,''))) NOT BETWEEN 1 AND 12000
     OR position('{{NEW_EXPIRY}}' in coalesce(p_body,'')) = 0 THEN
    RAISE EXCEPTION 'renewal_fields_invalid';
  END IF;

  SELECT * INTO v_permit FROM public.licenses
   WHERE id = p_permit_id AND permit_status = 'approved'
     AND expires_on IS NOT NULL AND driver_id IS NOT NULL
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'approved_permit_required'; END IF;
  IF v_permit.expires_on > (now() AT TIME ZONE 'Asia/Tehran')::date THEN
    RAISE EXCEPTION 'permit_not_expired';
  END IF;

  INSERT INTO public.permit_renewal_letters (
    permit_id, driver_id, previous_permit_number, previous_expires_on,
    renewed_permit_number, subject, body, status, created_by
  ) VALUES (
    v_permit.id, v_permit.driver_id, v_permit.number, v_permit.expires_on,
    btrim(p_new_permit_number), btrim(p_subject), btrim(p_body), 'draft', auth.uid()
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;



-- Only managers/admins or active secretariat specialists may create official driver responses.
CREATE OR REPLACE FUNCTION public.create_driver_official_response_letter(p_request_id uuid, p_subject text, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_role text; v_is_secretariat boolean; v_request public.driver_requests%ROWTYPE; v_letter_id uuid; v_driver_name text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501'; END IF;
  SELECT role,is_secretariat_expert INTO v_role,v_is_secretariat FROM public.profiles WHERE user_id=auth.uid() AND is_active=true AND approval_status='approved';
  IF NOT FOUND OR NOT (v_role IN ('manager','admin') OR (v_role='expert' AND COALESCE(v_is_secretariat,false))) THEN RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_request FROM public.driver_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.request_kind <> 'letter' THEN RAISE EXCEPTION 'نامه راننده پیدا نشد.' USING ERRCODE='23514'; END IF;
  IF v_request.status <> 'in_review' OR v_request.referred_to IS DISTINCT FROM auth.uid() AND v_role NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'ابتدا نامه باید به شما ارجاع شده باشد.' USING ERRCODE='42501';
  END IF;
  IF v_request.response_letter_id IS NOT NULL THEN
    SELECT id INTO v_letter_id FROM public.letters WHERE id=v_request.response_letter_id;
    IF v_letter_id IS NOT NULL THEN RETURN v_letter_id; END IF;
  END IF;
  IF length(btrim(COALESCE(p_subject,'')))<3 OR length(btrim(COALESCE(p_body,'')))<10 THEN
    RAISE EXCEPTION 'موضوع و متن پاسخ رسمی را کامل وارد کنید.' USING ERRCODE='23514';
  END IF;
  SELECT name INTO v_driver_name FROM public.drivers WHERE id=v_request.driver_id;
  INSERT INTO public.letters(direction,subject,body,correspondent,status,created_by,priority,driver_id,driver_request_id)
  VALUES('outgoing','پاسخ رسمی: '||btrim(p_subject),btrim(p_body),COALESCE(v_driver_name,'راننده'), 'ثبت شده',auth.uid(),'normal',v_request.driver_id,p_request_id)
  RETURNING id INTO v_letter_id;
  UPDATE public.driver_requests SET response_letter_id=v_letter_id, updated_at=now() WHERE id=p_request_id;
  INSERT INTO public.staff_notifications(user_id,notification_type,title,body,letter_id)
  SELECT p.user_id,'driver_response_draft','پیش‌نویس پاسخ رسمی آماده امضاء است',
    'پاسخ رسمی نامه راننده با شماره پیگیری '||v_request.request_no||' برای بررسی و امضای نهایی آماده شده است.',v_letter_id
  FROM public.profiles p WHERE p.role='manager' AND p.is_active=true AND p.approval_status='approved';
  RETURN v_letter_id;
END;
$function$
;



-- Rejected/unsigned letters can be moved to the recycle bin only by manager/admin.
CREATE OR REPLACE FUNCTION public.archive_letter_to_recycle_bin(p_letter_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_letter public.letters%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501'; END IF;
  SELECT p.role INTO v_role FROM public.profiles p
  WHERE p.user_id=v_actor AND p.is_active AND p.approval_status='approved';
  IF v_role NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'انتقال نامه به سطل بازیافت فقط برای مدیر سازمان و مدیرکل سامانه مجاز است.' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_letter FROM public.letters
  WHERE id=p_letter_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'نامه فعال پیدا نشد.' USING ERRCODE='P0002'; END IF;
  IF v_letter.manager_signed_at IS NOT NULL
     OR v_letter.status IN ('امضا شده','صادر شده','در انتظار پاسخ','مختومه') THEN
    RAISE EXCEPTION 'نامه امضاشده یا صادرشده قابل انتقال به سطل بازیافت نیست.' USING ERRCODE='42501';
  END IF;
  UPDATE public.letters
     SET deleted_at=now(), deleted_by=v_actor, updated_at=now()
   WHERE id=p_letter_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'انتقال نامه به سطل بازیافت انجام نشد.'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_letter_from_recycle_bin(p_letter_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501'; END IF;
  SELECT p.role INTO v_role FROM public.profiles p
  WHERE p.user_id=v_actor AND p.is_active AND p.approval_status='approved';
  IF v_role NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'بازیابی نامه فقط برای مدیر سازمان و مدیرکل سامانه مجاز است.' USING ERRCODE='42501';
  END IF;
  UPDATE public.letters
     SET deleted_at=NULL, deleted_by=NULL, updated_at=now()
   WHERE id=p_letter_id AND deleted_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'نامه در سطل بازیافت پیدا نشد.' USING ERRCODE='P0002'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_letter_to_recycle_bin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_letter_from_recycle_bin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_letter_to_recycle_bin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_letter_from_recycle_bin(uuid) TO authenticated;


-- Experts cannot inspect the audit trail of recycled letters; manager/admin retain full access.
DROP POLICY IF EXISTS staff_read_letter_audit_log ON public.letter_audit_log;
CREATE POLICY staff_read_letter_audit_log ON public.letter_audit_log
FOR SELECT TO authenticated USING (
  current_app_role()='manager'
  OR (
    EXISTS (SELECT 1 FROM public.letters l
      WHERE l.id=letter_audit_log.letter_id AND l.deleted_at IS NULL)
    AND current_app_role()='expert'
    AND EXISTS (SELECT 1 FROM public.profiles p
      WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
        AND NOT COALESCE(p.is_disciplinary_committee,false))
  )
);
