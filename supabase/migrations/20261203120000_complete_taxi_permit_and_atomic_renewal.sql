-- Production-safe taxi permit workflow and atomic renewal.
-- Existing license rows are preserved as legacy records (permit_status remains NULL).
ALTER TABLE public.licenses
  ADD COLUMN IF NOT EXISTS permit_status text,
  ADD COLUMN IF NOT EXISTS driver_first_name text,
  ADD COLUMN IF NOT EXISTS driver_last_name text,
  ADD COLUMN IF NOT EXISTS identity_number text,
  ADD COLUMN IF NOT EXISTS driver_national_code text,
  ADD COLUMN IF NOT EXISTS father_name text,
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS birth_place text,
  ADD COLUMN IF NOT EXISTS vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vehicle_type text,
  ADD COLUMN IF NOT EXISTS taxi_row_no text,
  ADD COLUMN IF NOT EXISTS vehicle_plate text,
  ADD COLUMN IF NOT EXISTS usage_type text,
  ADD COLUMN IF NOT EXISTS mission_location text,
  ADD COLUMN IF NOT EXISTS issued_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS rejected_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejected_at timestamptz,
  ADD COLUMN IF NOT EXISTS void_reason text,
  ADD COLUMN IF NOT EXISTS voided_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS voided_at timestamptz,
  ADD COLUMN IF NOT EXISTS replaces_license_id uuid REFERENCES public.licenses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS workflow_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approval_signature_data_url text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'licenses_permit_status_check') THEN
    ALTER TABLE public.licenses ADD CONSTRAINT licenses_permit_status_check
      CHECK (permit_status IS NULL OR permit_status IN ('draft','submitted','approved','rejected','voided'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'licenses_official_permit_required_fields_check') THEN
    ALTER TABLE public.licenses ADD CONSTRAINT licenses_official_permit_required_fields_check
      CHECK (
        permit_status IS NULL OR (
          driver_id IS NOT NULL AND vehicle_id IS NOT NULL AND issued_by IS NOT NULL
          AND NULLIF(btrim(number), '') IS NOT NULL
          AND NULLIF(btrim(driver_first_name), '') IS NOT NULL
          AND NULLIF(btrim(driver_last_name), '') IS NOT NULL
          AND NULLIF(btrim(driver_national_code), '') IS NOT NULL
          AND NULLIF(btrim(father_name), '') IS NOT NULL
          AND birth_date IS NOT NULL
          AND NULLIF(btrim(birth_place), '') IS NOT NULL
          AND issued_on IS NOT NULL AND expires_on > issued_on
          AND NULLIF(btrim(vehicle_type), '') IS NOT NULL
          AND NULLIF(btrim(taxi_row_no), '') IS NOT NULL
          AND NULLIF(btrim(vehicle_plate), '') IS NOT NULL
          AND NULLIF(btrim(usage_type), '') IS NOT NULL
          AND NULLIF(btrim(mission_location), '') IS NOT NULL
        )
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'licenses_workflow_history_array_check') THEN
    ALTER TABLE public.licenses ADD CONSTRAINT licenses_workflow_history_array_check
      CHECK (jsonb_typeof(workflow_history) = 'array');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS licenses_permit_status_expiry_idx
  ON public.licenses (permit_status, expires_on);
CREATE INDEX IF NOT EXISTS licenses_replaces_license_idx
  ON public.licenses (replaces_license_id) WHERE replaces_license_id IS NOT NULL;
-- Official permit numbers are unique across all active workflow records; legacy rows stay untouched.
CREATE UNIQUE INDEX IF NOT EXISTS licenses_official_permit_number_uidx
  ON public.licenses (lower(btrim(number)))
  WHERE permit_status IS NOT NULL AND permit_status <> 'voided'
    AND NULLIF(btrim(number), '') IS NOT NULL;

-- Renewal letters are immutable after manager signature. The previous permit
-- number/date are snapshotted so every renewal remains auditable.
CREATE SEQUENCE IF NOT EXISTS public.permit_renewal_letter_no_seq;
CREATE TABLE IF NOT EXISTS public.permit_renewal_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permit_id uuid NOT NULL REFERENCES public.licenses(id) ON DELETE RESTRICT,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  previous_permit_number text,
  previous_expires_on date NOT NULL,
  renewed_permit_number text NOT NULL CHECK (char_length(btrim(renewed_permit_number)) BETWEEN 1 AND 100),
  renewed_expires_on date,
  letter_number text UNIQUE,
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 250),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 12000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_manager','sent')),
  created_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  manager_signed_at timestamptz,
  manager_signed_by uuid REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  manager_signed_name text,
  manager_signature_data_url text,
  sent_at timestamptz,
  CONSTRAINT permit_renewal_letters_signature_state_check CHECK (
    (status <> 'sent') OR
    (manager_signed_at IS NOT NULL AND manager_signed_by IS NOT NULL
      AND manager_signed_name IS NOT NULL AND manager_signature_data_url IS NOT NULL
      AND renewed_expires_on IS NOT NULL AND letter_number IS NOT NULL AND sent_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS permit_renewal_letters_driver_status_idx
  ON public.permit_renewal_letters (driver_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS permit_renewal_letters_permit_idx
  ON public.permit_renewal_letters (permit_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS permit_renewal_one_open_per_permit_idx
  ON public.permit_renewal_letters (permit_id)
  WHERE status IN ('draft','pending_manager');

ALTER TABLE public.permit_renewal_letters ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.permit_renewal_letters TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.permit_renewal_letters FROM anon, authenticated;

DROP POLICY IF EXISTS permit_renewal_read_staff ON public.permit_renewal_letters;
CREATE POLICY permit_renewal_read_staff ON public.permit_renewal_letters
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_license_expert AND NOT p.is_disciplinary_committee
    )
  );

DROP POLICY IF EXISTS permit_renewal_read_own_sent ON public.permit_renewal_letters;
CREATE POLICY permit_renewal_read_own_sent ON public.permit_renewal_letters
  FOR SELECT TO authenticated
  USING (
    status = 'sent'
    AND driver_id = public.current_driver_id()
    AND public.current_app_role() = 'driver'
  );

-- Preserve the existing legacy-license read path while exposing permit records
-- to the single system admin as read-only oversight.
DROP POLICY IF EXISTS staff_select_licenses ON public.licenses;
CREATE POLICY staff_select_licenses ON public.licenses
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
      )
    )
  );

-- New permits can only be created by the system admin or an approved,
-- designated license expert. Existing driver upload policies remain intact.
DROP POLICY IF EXISTS staff_insert_licenses ON public.licenses;
CREATE POLICY staff_insert_licenses ON public.licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    permit_status = 'draft'
    AND issued_by = auth.uid()
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles admin_profile
        WHERE admin_profile.user_id = auth.uid()
          AND admin_profile.role = 'admin'
          AND admin_profile.is_active
          AND admin_profile.approval_status = 'approved'
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_license_expert AND NOT p.is_disciplinary_committee
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = public.licenses.vehicle_id AND v.driver_id = public.licenses.driver_id
    )
  );

-- Only the original issuer may edit their own draft/returned permit. Managers
-- change workflow state only through the guarded RPC functions below.
DROP POLICY IF EXISTS staff_update_licenses ON public.licenses;
CREATE POLICY staff_update_licenses ON public.licenses
  FOR UPDATE TO authenticated
  USING (
    permit_status IN ('draft','rejected')
    AND issued_by = auth.uid()
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles admin_profile
        WHERE admin_profile.user_id = auth.uid()
          AND admin_profile.role = 'admin'
          AND admin_profile.is_active
          AND admin_profile.approval_status = 'approved'
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_license_expert AND NOT p.is_disciplinary_committee
      )
    )
  )
  WITH CHECK (
    permit_status IN ('draft','rejected')
    AND issued_by = auth.uid()
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles admin_profile
        WHERE admin_profile.user_id = auth.uid()
          AND admin_profile.role = 'admin'
          AND admin_profile.is_active
          AND admin_profile.approval_status = 'approved'
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_license_expert AND NOT p.is_disciplinary_committee
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = public.licenses.vehicle_id AND v.driver_id = public.licenses.driver_id
    )
  );

DROP POLICY IF EXISTS staff_delete_licenses ON public.licenses;
CREATE POLICY staff_delete_licenses ON public.licenses
  FOR DELETE TO authenticated
  USING (
    permit_status IS NULL
    AND public.current_app_role() = 'manager'
  );

-- Drivers may only create or edit their legacy document uploads. They cannot
-- set permit workflow states or impersonate an administrative issuer.
DROP POLICY IF EXISTS driver_insert_own_license ON public.licenses;
CREATE POLICY driver_insert_own_license ON public.licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    driver_id = public.current_driver_id()
    AND file_path IS NOT NULL
    AND status = 'در حال بررسی'
    AND permit_status IS NULL
  );

DROP POLICY IF EXISTS driver_update_own_pending_license ON public.licenses;
CREATE POLICY driver_update_own_pending_license ON public.licenses
  FOR UPDATE TO authenticated
  USING (
    driver_id = public.current_driver_id()
    AND status = 'در حال بررسی'
    AND permit_status IS NULL
  )
  WITH CHECK (
    driver_id = public.current_driver_id()
    AND status = 'در حال بررسی'
    AND file_path IS NOT NULL
    AND permit_status IS NULL
  );

-- Legacy managers retain edit access to old rows only; no permit workflow row
-- can be changed outside the state-machine RPCs.
DROP POLICY IF EXISTS manager_update_legacy_licenses ON public.licenses;
CREATE POLICY manager_update_legacy_licenses ON public.licenses
  FOR UPDATE TO authenticated
  USING (permit_status IS NULL AND public.current_app_role() = 'manager')
  WITH CHECK (permit_status IS NULL AND public.current_app_role() = 'manager');

CREATE OR REPLACE FUNCTION public.submit_taxi_permit_for_approval(p_license_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_license public.licenses%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT (
    EXISTS (
        SELECT 1 FROM public.profiles admin_profile
        WHERE admin_profile.user_id = auth.uid()
          AND admin_profile.role = 'admin'
          AND admin_profile.is_active
          AND admin_profile.approval_status = 'approved'
      )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_license_expert AND NOT p.is_disciplinary_committee
    )
  ) THEN RAISE EXCEPTION 'license_expert_required'; END IF;

  SELECT * INTO v_license FROM public.licenses WHERE id = p_license_id FOR UPDATE;
  IF NOT FOUND OR v_license.issued_by IS DISTINCT FROM auth.uid()
     OR v_license.permit_status NOT IN ('draft','rejected')
     OR NOT EXISTS (
       SELECT 1 FROM public.vehicles v
       WHERE v.id = v_license.vehicle_id AND v.driver_id = v_license.driver_id
     ) THEN
    RAISE EXCEPTION 'permit_not_submittable';
  END IF;

  UPDATE public.licenses
     SET permit_status = 'submitted', status = 'در انتظار تأیید مدیر',
         submitted_at = now(), rejection_reason = NULL,
         rejected_by = NULL, rejected_at = NULL,
         workflow_history = workflow_history || jsonb_build_array(
           jsonb_build_object('action','submitted','at',now(),'actor_id',auth.uid())
         )
   WHERE id = p_license_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.decide_taxi_permit(
  p_license_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_license public.licenses%ROWTYPE;
  v_manager public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_manager FROM public.profiles
   WHERE user_id = auth.uid() AND role = 'manager'
     AND is_active AND approval_status = 'approved'
   FOR SHARE;
  IF auth.uid() IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'manager_required'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','return') THEN RAISE EXCEPTION 'invalid_decision'; END IF;
  IF p_decision = 'return' AND char_length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'return_reason_required';
  END IF;
  IF p_decision = 'approve' AND nullif(v_manager.signature_data_url,'') IS NULL THEN
    RAISE EXCEPTION 'manager_signature_required';
  END IF;

  SELECT * INTO v_license FROM public.licenses WHERE id = p_license_id FOR UPDATE;
  IF NOT FOUND OR v_license.permit_status <> 'submitted'
     OR v_license.issued_by IS NULL OR v_license.issued_by = auth.uid() THEN
    RAISE EXCEPTION 'permit_not_decidable';
  END IF;

  IF p_decision = 'approve' THEN
    UPDATE public.licenses
       SET permit_status = 'approved', status = 'معتبر',
           approved_by = auth.uid(), approved_at = now(),
           approval_signature_data_url = v_manager.signature_data_url,
           workflow_history = workflow_history || jsonb_build_array(
             jsonb_build_object('action','approved','at',now(),'actor_id',auth.uid())
           )
     WHERE id = p_license_id;
  ELSE
    UPDATE public.licenses
       SET permit_status = 'rejected', status = 'نیازمند اصلاح',
           rejection_reason = btrim(p_reason), rejected_by = auth.uid(), rejected_at = now(),
           workflow_history = workflow_history || jsonb_build_array(
             jsonb_build_object('action','returned_for_correction','at',now(),'actor_id',auth.uid(),'reason',btrim(p_reason))
           )
     WHERE id = p_license_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.void_taxi_permit(p_license_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_license public.licenses%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'manager'
      AND p.is_active AND p.approval_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'manager_required';
  END IF;
  IF char_length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'void_reason_required';
  END IF;
  SELECT * INTO v_license FROM public.licenses WHERE id = p_license_id FOR UPDATE;
  IF NOT FOUND OR v_license.permit_status <> 'approved'
     OR v_license.issued_by IS NOT DISTINCT FROM auth.uid()
     OR EXISTS (SELECT 1 FROM public.licenses child WHERE child.replaces_license_id = p_license_id) THEN
    RAISE EXCEPTION 'permit_not_voidable';
  END IF;
  UPDATE public.licenses
     SET permit_status = 'voided', status = 'باطل',
         void_reason = btrim(p_reason), voided_by = auth.uid(), voided_at = now(),
         workflow_history = workflow_history || jsonb_build_array(
           jsonb_build_object('action','voided','at',now(),'actor_id',auth.uid(),'reason',btrim(p_reason))
         )
   WHERE id = p_license_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_permit_renewal_draft(
  p_permit_id uuid,
  p_new_permit_number text,
  p_subject text,
  p_body text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_permit public.licenses%ROWTYPE;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'expert'
      AND p.is_active AND p.approval_status = 'approved'
      AND p.is_license_expert AND NOT p.is_disciplinary_committee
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
$$;

CREATE OR REPLACE FUNCTION public.submit_permit_renewal_for_manager(p_letter_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'expert'
      AND p.is_active AND p.approval_status = 'approved'
      AND p.is_license_expert AND NOT p.is_disciplinary_committee
  ) THEN RAISE EXCEPTION 'license_expert_required'; END IF;

  UPDATE public.permit_renewal_letters
     SET status = 'pending_manager', submitted_at = now()
   WHERE id = p_letter_id AND created_by = auth.uid() AND status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'renewal_not_submittable'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_permit_renewal(p_letter_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_letter public.permit_renewal_letters%ROWTYPE;
  v_permit public.licenses%ROWTYPE;
  v_manager public.profiles%ROWTYPE;
  v_approval_date date := (now() at time zone 'Asia/Tehran')::date;
  v_new_expiry date;
  v_letter_no text;
  v_body text;
BEGIN
  SELECT * INTO v_manager FROM public.profiles
   WHERE user_id = auth.uid() AND role = 'manager'
     AND is_active AND approval_status = 'approved'
   FOR SHARE;
  IF auth.uid() IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'manager_required'; END IF;
  IF nullif(v_manager.signature_data_url,'') IS NULL THEN RAISE EXCEPTION 'manager_signature_required'; END IF;

  SELECT * INTO v_letter FROM public.permit_renewal_letters
   WHERE id = p_letter_id AND status = 'pending_manager'
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'renewal_not_pending'; END IF;

  SELECT * INTO v_permit FROM public.licenses
   WHERE id = v_letter.permit_id AND driver_id = v_letter.driver_id
     AND permit_status = 'approved'
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'approved_permit_required'; END IF;
  IF v_permit.expires_on IS DISTINCT FROM v_letter.previous_expires_on
     OR v_permit.number IS DISTINCT FROM v_letter.previous_permit_number THEN
    RAISE EXCEPTION 'permit_changed_since_renewal_draft';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('talesh-permit-number:' || lower(btrim(v_letter.renewed_permit_number))));
  IF EXISTS (
    SELECT 1 FROM public.licenses l
    WHERE l.id <> v_permit.id
      AND lower(btrim(l.number)) = lower(btrim(v_letter.renewed_permit_number))
      AND l.permit_status IS DISTINCT FROM 'voided'
  ) THEN RAISE EXCEPTION 'renewed_permit_number_already_exists'; END IF;

  v_new_expiry := ((CASE
    WHEN v_permit.expires_on >= v_approval_date THEN v_permit.expires_on
    ELSE v_approval_date
  END) + interval '2 years')::date;
  v_letter_no := 'PT-' || to_char(v_approval_date,'YYYY') || '-' ||
    lpad(nextval('public.permit_renewal_letter_no_seq')::text, 6, '0');
  v_body := replace(replace(v_letter.body, '{{NEW_EXPIRY}}', to_char(v_new_expiry,'YYYY-MM-DD')),
                    '{{NEW_NUMBER}}', v_letter.renewed_permit_number);

  UPDATE public.licenses
     SET number = v_letter.renewed_permit_number,
         expires_on = v_new_expiry,
         status = 'معتبر',
         workflow_history = workflow_history || jsonb_build_array(
           jsonb_build_object(
             'action','permit_renewed','at',now(),'actor_id',auth.uid(),
             'old_number',v_permit.number,'new_number',v_letter.renewed_permit_number,
             'old_expires_on',v_permit.expires_on,'new_expires_on',v_new_expiry,
             'renewal_letter_id',v_letter.id
           )
         )
   WHERE id = v_permit.id;

  UPDATE public.permit_renewal_letters
     SET status = 'sent',
         renewed_expires_on = v_new_expiry,
         letter_number = v_letter_no,
         body = v_body,
         manager_signed_at = now(),
         manager_signed_by = auth.uid(),
         manager_signed_name = v_manager.full_name,
         manager_signature_data_url = v_manager.signature_data_url,
         sent_at = now()
   WHERE id = v_letter.id;

  INSERT INTO public.driver_messages (sender_id, recipient_driver_id, body)
  VALUES (
    auth.uid(), v_letter.driver_id,
    'پروانه تاکسیرانی شما تمدید شد. شماره پروانه: ' || v_letter.renewed_permit_number ||
    '؛ اعتبار تا: ' || to_char(v_new_expiry,'YYYY-MM-DD') ||
    '؛ شماره نامه تمدید: ' || v_letter_no
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_taxi_permit_for_approval(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_taxi_permit(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.void_taxi_permit(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_permit_renewal_draft(uuid,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_permit_renewal_for_manager(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalize_permit_renewal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_taxi_permit_for_approval(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_taxi_permit(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.void_taxi_permit(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_permit_renewal_draft(uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_permit_renewal_for_manager(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_permit_renewal(uuid) TO authenticated;
