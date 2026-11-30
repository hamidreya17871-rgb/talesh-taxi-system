/*
  Official Tâlesh taxi permit workflow.
  Existing driver-uploaded licence rows are retained as legacy records.
  Only an assigned licence expert can edit a permit draft; only a manager can
  approve it. Approval snapshots the manager's saved signature and locks fields.
*/
ALTER TABLE public.licenses
  ADD COLUMN IF NOT EXISTS permit_status text NOT NULL DEFAULT 'legacy',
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
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approval_signature_data_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.licenses'::regclass
      AND conname = 'licenses_permit_status_check'
  ) THEN
    ALTER TABLE public.licenses
      ADD CONSTRAINT licenses_permit_status_check
      CHECK (permit_status IN ('legacy','draft','submitted','approved','rejected'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS licenses_permit_status_created_idx
  ON public.licenses (permit_status, created_at DESC);

-- Replace broad staff write policies with the dedicated issuance workflow.
DROP POLICY IF EXISTS staff_select_licenses ON public.licenses;
DROP POLICY IF EXISTS staff_insert_licenses ON public.licenses;
DROP POLICY IF EXISTS staff_update_licenses ON public.licenses;
DROP POLICY IF EXISTS staff_delete_licenses ON public.licenses;
DROP POLICY IF EXISTS permit_expert_select_licenses ON public.licenses;
DROP POLICY IF EXISTS permit_expert_insert_licenses ON public.licenses;
DROP POLICY IF EXISTS permit_expert_update_drafts ON public.licenses;
DROP POLICY IF EXISTS permit_driver_select_own_licenses ON public.licenses;

CREATE POLICY permit_staff_select_licenses ON public.licenses
  FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('manager','admin','expert'));

CREATE POLICY permit_expert_insert_licenses ON public.licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_license_expert = true
    )
    AND permit_status = 'draft'
    AND issued_by = auth.uid()
    AND approved_at IS NULL
    AND approved_by IS NULL
  );

CREATE POLICY permit_expert_update_drafts ON public.licenses
  FOR UPDATE TO authenticated
  USING (
    permit_status IN ('draft','rejected')
    AND approved_at IS NULL
    AND public.current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_license_expert = true
    )
  )
  WITH CHECK (
    permit_status IN ('draft','rejected')
    AND approved_at IS NULL
    AND approved_by IS NULL
    AND issued_by = auth.uid()
    AND public.current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_license_expert = true
    )
  );

-- Keep the driver's existing self-service licence-upload flow read-only to staff workflow.
DROP POLICY IF EXISTS "driver_select_own_licenses" ON public.licenses;
CREATE POLICY "driver_select_own_licenses" ON public.licenses
  FOR SELECT TO authenticated
  USING (driver_id = public.current_driver_id());

-- Drivers may still submit their own scanned licence records, but those rows are legacy
-- records and cannot be used to bypass the official permit approval workflow.
DROP POLICY IF EXISTS "driver_insert_own_license" ON public.licenses;
CREATE POLICY "driver_insert_own_license" ON public.licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    driver_id = public.current_driver_id()
    AND file_path IS NOT NULL
    AND status = 'در حال بررسی'
    AND permit_status = 'legacy'
  );

DROP POLICY IF EXISTS "driver_update_own_pending_license" ON public.licenses;
CREATE POLICY "driver_update_own_pending_license" ON public.licenses
  FOR UPDATE TO authenticated
  USING (driver_id = public.current_driver_id() AND status = 'در حال بررسی' AND permit_status = 'legacy')
  WITH CHECK (driver_id = public.current_driver_id() AND status = 'در حال بررسی' AND file_path IS NOT NULL AND permit_status = 'legacy');

-- Restrict direct column updates; manager approval is only through the checked RPC below.
REVOKE UPDATE ON public.licenses FROM authenticated;
GRANT UPDATE (
  kind, number, owner, issued_on, expires_on, status, notes, driver_id, file_path,
  permit_status, father_name, birth_date, birth_place, vehicle_id, vehicle_type,
  taxi_row_no, vehicle_plate, usage_type, mission_location, issued_by, submitted_at
) ON public.licenses TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_taxi_permit(p_license_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.current_app_role() <> 'expert'
     OR NOT EXISTS (
       SELECT 1 FROM public.profiles p
       WHERE p.user_id = auth.uid() AND p.is_active
         AND p.approval_status = 'approved' AND p.is_license_expert = true
     ) THEN
    RAISE EXCEPTION 'اجازه ارسال پروانه برای تأیید را ندارید';
  END IF;

  UPDATE public.licenses
  SET permit_status = 'submitted', submitted_at = now()
  WHERE id = p_license_id
    AND issued_by = auth.uid()
    AND permit_status IN ('draft','rejected')
    AND approved_at IS NULL
    AND issued_on IS NOT NULL
    AND expires_on IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'پروانه قابل ارسال نیست یا اطلاعات تاریخ صدور و انقضا کامل نیست';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_taxi_permit(p_license_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_signature text;
BEGIN
  IF public.current_app_role() NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'فقط مدیر سازمان مجاز به تأیید پروانه است';
  END IF;

  SELECT p.signature_data_url INTO v_signature
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
    AND p.is_active
    AND p.approval_status = 'approved'
    AND p.role IN ('manager','admin');

  IF v_signature IS NULL OR length(v_signature) < 40 OR v_signature NOT LIKE 'data:image/%' THEN
    RAISE EXCEPTION 'ابتدا امضای خود را در بخش پروفایل ثبت کنید';
  END IF;

  UPDATE public.licenses
  SET permit_status = 'approved',
      status = 'معتبر',
      approved_by = auth.uid(),
      approved_at = now(),
      approval_signature_data_url = v_signature
  WHERE id = p_license_id
    AND permit_status = 'submitted'
    AND approved_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'این پروانه در انتظار تأیید مدیر نیست';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_taxi_permit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_taxi_permit(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.approve_taxi_permit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_taxi_permit(uuid) TO authenticated;
