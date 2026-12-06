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


-- Preserve each specialty as an independent permission. A committee flag must not
-- revoke permissions explicitly granted by another active specialty.
-- Admins receive operational letter access, but permanent deletion remains in
-- the dedicated manager/admin server workflow.

CREATE POLICY system_admin_read_letters ON public.letters
FOR SELECT TO authenticated USING (current_app_role() = 'admin');
CREATE POLICY system_admin_insert_letters ON public.letters
FOR INSERT TO authenticated WITH CHECK (current_app_role() = 'admin' AND created_by = auth.uid());
CREATE POLICY system_admin_update_letters ON public.letters
FOR UPDATE TO authenticated USING (current_app_role() = 'admin')
WITH CHECK (current_app_role() = 'admin');

CREATE POLICY secretariat_specialty_insert_letters ON public.letters
FOR INSERT TO authenticated WITH CHECK (
  created_by = auth.uid() AND current_app_role() = 'expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_read_letters ON public.letters
FOR SELECT TO authenticated USING (
  current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_update_letters ON public.letters
FOR UPDATE TO authenticated USING (
  current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
) WITH CHECK (
  current_app_role() = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);

CREATE POLICY system_admin_read_letter_referrals ON public.letter_referrals
FOR SELECT TO authenticated USING (current_app_role() = 'admin');
CREATE POLICY system_admin_insert_letter_referrals ON public.letter_referrals
FOR INSERT TO authenticated WITH CHECK (current_app_role() = 'admin' AND created_by=auth.uid());
CREATE POLICY system_admin_update_letter_referrals ON public.letter_referrals
FOR UPDATE TO authenticated USING (current_app_role() = 'admin')
WITH CHECK (current_app_role() = 'admin');
CREATE POLICY secretariat_specialty_insert_letter_referrals ON public.letter_referrals
FOR INSERT TO authenticated WITH CHECK (
  created_by=auth.uid() AND private.is_active_staff_user(referred_to)
  AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_read_letter_referrals ON public.letter_referrals
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY system_admin_read_all_letter_referrals ON public.letter_referrals
FOR SELECT TO authenticated USING (current_app_role()='admin');

CREATE POLICY system_admin_read_letter_workflow_events ON public.letter_workflow_events
FOR SELECT TO authenticated USING (current_app_role()='admin');
CREATE POLICY secretariat_specialty_read_letter_workflow_events ON public.letter_workflow_events
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);

CREATE POLICY system_admin_read_letter_attachments ON public.letter_attachments
FOR SELECT TO authenticated USING (current_app_role()='admin');
CREATE POLICY system_admin_insert_letter_attachments ON public.letter_attachments
FOR INSERT TO authenticated WITH CHECK (current_app_role()='admin' AND created_by=auth.uid());
CREATE POLICY secretariat_specialty_read_letter_attachments ON public.letter_attachments
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_insert_letter_attachments ON public.letter_attachments
FOR INSERT TO authenticated WITH CHECK (
  created_by=auth.uid() AND current_app_role()='expert'
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid()
    AND p.is_active AND p.approval_status='approved' AND p.is_secretariat_expert)
  AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id=letter_attachments.letter_id)
);

CREATE POLICY system_admin_read_letter_audit_log ON public.letter_audit_log
FOR SELECT TO authenticated USING (current_app_role()='admin');
CREATE POLICY secretariat_specialty_read_letter_audit_log ON public.letter_audit_log
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);

-- Staff lists used by the archive need driver and vehicle labels. Secretariat
-- experts may read those records; line specialists get names only via RPC below.
CREATE POLICY secretariat_specialty_read_drivers ON public.drivers
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
);
CREATE POLICY secretariat_specialty_read_vehicles ON public.vehicles
FOR SELECT TO authenticated USING (
  current_app_role()='expert' AND EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id=auth.uid() AND p.is_active AND p.approval_status='approved'
      AND p.is_secretariat_expert)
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
