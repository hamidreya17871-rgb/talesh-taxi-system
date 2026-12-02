/*
  Official Tâlesh taxi permit workflow.
  Release gate: do not apply to production until the final permit template is present
  and a verified database backup / migration-history reconciliation is complete.
  Existing driver-uploaded licence rows are retained as legacy records.
  Only an assigned licence expert can edit a permit draft; only a manager can
  approve it. Approval snapshots the manager's saved signature and locks fields.
*/
ALTER TABLE public.licenses
  ADD COLUMN IF NOT EXISTS permit_status text NOT NULL DEFAULT 'legacy',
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
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.licenses'::regclass
      AND conname = 'licenses_permit_status_check'
  ) THEN
    ALTER TABLE public.licenses
      ADD CONSTRAINT licenses_permit_status_check
      CHECK (permit_status IN ('legacy','draft','submitted','approved','rejected','voided'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.licenses'::regclass
      AND conname = 'licenses_workflow_history_array_check'
  ) THEN
    ALTER TABLE public.licenses
      ADD CONSTRAINT licenses_workflow_history_array_check
      CHECK (jsonb_typeof(workflow_history) = 'array');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS licenses_single_replacement_uidx
  ON public.licenses (replaces_license_id)
  WHERE replaces_license_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.validate_taxi_permit_replacement_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.replaces_license_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.replaces_license_id = NEW.id
     OR NOT EXISTS (
       SELECT 1 FROM public.licenses old
       WHERE old.id = NEW.replaces_license_id
         AND old.permit_status = 'voided'
         AND old.driver_id = NEW.driver_id
         AND old.vehicle_id = NEW.vehicle_id
         AND NOT EXISTS (
           SELECT 1 FROM public.licenses prior
           WHERE prior.replaces_license_id = old.id
         )
     ) THEN
    RAISE EXCEPTION 'پروانه جایگزین باید برای همان راننده و خودرو و فقط به‌جای پروانه باطل‌شده ثبت شود';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_taxi_permit_replacement_insert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS validate_taxi_permit_replacement_insert ON public.licenses;
CREATE TRIGGER validate_taxi_permit_replacement_insert
  BEFORE INSERT ON public.licenses
  FOR EACH ROW EXECUTE FUNCTION public.validate_taxi_permit_replacement_insert();

CREATE INDEX IF NOT EXISTS licenses_permit_status_created_idx
  ON public.licenses (permit_status, created_at DESC);

-- Official permit numbers must be unique; legacy uploads keep their historical numbering.
CREATE UNIQUE INDEX IF NOT EXISTS licenses_official_permit_number_uidx
  ON public.licenses (btrim(number))
  WHERE permit_status <> 'legacy' AND NULLIF(btrim(number), '') IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.licenses'::regclass
      AND conname = 'licenses_official_permit_required_fields_check'
  ) THEN
    ALTER TABLE public.licenses
      ADD CONSTRAINT licenses_official_permit_required_fields_check
      CHECK (
        permit_status = 'legacy'
        OR (
          driver_id IS NOT NULL
          AND vehicle_id IS NOT NULL
          AND NULLIF(btrim(number), '') IS NOT NULL
          AND NULLIF(btrim(driver_first_name), '') IS NOT NULL
          AND NULLIF(btrim(driver_last_name), '') IS NOT NULL
          AND NULLIF(btrim(driver_national_code), '') IS NOT NULL
          AND NULLIF(btrim(father_name), '') IS NOT NULL
          AND birth_date IS NOT NULL
          AND NULLIF(btrim(birth_place), '') IS NOT NULL
          AND issued_on IS NOT NULL
          AND expires_on > issued_on
          AND NULLIF(btrim(vehicle_type), '') IS NOT NULL
          AND NULLIF(btrim(taxi_row_no), '') IS NOT NULL
          AND NULLIF(btrim(vehicle_plate), '') IS NOT NULL
          AND NULLIF(btrim(usage_type), '') IS NOT NULL
          AND NULLIF(btrim(mission_location), '') IS NOT NULL
        )
      );
  END IF;
END $$;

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
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee)
    )
  );

-- Preserve the existing generic staff workflow for legacy licence/document rows.
CREATE POLICY permit_staff_insert_legacy_licenses ON public.licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    permit_status = 'legacy'
    AND public.current_app_role() IN ('manager','expert')
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
    )
  );

CREATE POLICY permit_staff_update_legacy_licenses ON public.licenses
  FOR UPDATE TO authenticated
  USING (
    permit_status = 'legacy'
    AND (
      public.current_app_role() IN ('manager','expert')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'admin'
          AND p.is_active = true AND p.approval_status = 'approved'
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
    )
  )
  WITH CHECK (
    permit_status = 'legacy'
    AND (
      public.current_app_role() IN ('manager','expert')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'admin'
          AND p.is_active = true AND p.approval_status = 'approved'
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
    )
  );

CREATE POLICY permit_staff_delete_legacy_licenses ON public.licenses
  FOR DELETE TO authenticated
  USING (
    permit_status = 'legacy'
    AND public.current_app_role() IN ('manager','expert')
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
    )
  );

CREATE POLICY permit_expert_insert_licenses ON public.licenses
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      (
        public.current_app_role() = 'expert'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND p.role = 'expert'
            AND p.is_active
            AND p.approval_status = 'approved'
            AND p.is_license_expert = true
            AND p.is_disciplinary_committee = false
        )
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.is_active
          AND p.approval_status = 'approved'
      )
    )
    AND permit_status = 'draft'
    AND driver_id IS NOT NULL
    AND vehicle_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.driver_id = driver_id)
    AND issued_by = auth.uid()
    AND status = 'پیش‌نویس'
    AND approved_at IS NULL
    AND approved_by IS NULL
    AND approval_signature_data_url IS NULL
    AND void_reason IS NULL AND voided_by IS NULL AND voided_at IS NULL
    AND workflow_history = '[]'::jsonb
  );

CREATE POLICY permit_expert_update_drafts ON public.licenses
  FOR UPDATE TO authenticated
  USING (
    permit_status IN ('draft','rejected')
    AND issued_by = auth.uid()
    AND approved_at IS NULL
    AND (
      (
        public.current_app_role() = 'expert'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND p.role = 'expert'
            AND p.is_active
            AND p.approval_status = 'approved'
            AND p.is_license_expert = true
            AND p.is_disciplinary_committee = false
        )
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.is_active
          AND p.approval_status = 'approved'
      )
    )
  )
  WITH CHECK (
    permit_status IN ('draft','rejected','submitted')
    AND approved_at IS NULL
    AND approved_by IS NULL
    AND issued_by = auth.uid()
    AND (
      (
        public.current_app_role() = 'expert'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND p.role = 'expert'
            AND p.is_active
            AND p.approval_status = 'approved'
            AND p.is_license_expert = true
            AND p.is_disciplinary_committee = false
        )
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.is_active
          AND p.approval_status = 'approved'
      )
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

-- Restrict direct column updates; row-level policies and the trigger enforce each transition.
REVOKE UPDATE ON public.licenses FROM authenticated;
GRANT UPDATE (
  kind, number, owner, issued_on, expires_on, status, notes, driver_id, file_path,
  permit_status, driver_first_name, driver_last_name, identity_number, driver_national_code,
  father_name, birth_date, birth_place, vehicle_id, vehicle_type,
  taxi_row_no, vehicle_plate, usage_type, mission_location, issued_by, submitted_at, rejection_reason
) ON public.licenses TO authenticated;

DROP POLICY IF EXISTS permit_manager_approve_submitted ON public.licenses;
CREATE POLICY permit_manager_review_submitted ON public.licenses
  FOR UPDATE TO authenticated
  USING (
    public.current_app_role() = 'manager'
    AND issued_by <> (SELECT auth.uid())
    AND permit_status IN ('submitted','approved')
  )
  WITH CHECK (
    public.current_app_role() = 'manager'
    AND (
      (permit_status = 'approved' AND status = 'معتبر'
        AND approved_by = auth.uid() AND approved_at IS NOT NULL
        AND approval_signature_data_url IS NOT NULL AND rejection_reason IS NULL
        AND rejected_by IS NULL AND rejected_at IS NULL)
      OR
      (permit_status = 'rejected' AND status = 'نیازمند اصلاح'
        AND NULLIF(btrim(rejection_reason), '') IS NOT NULL
        AND rejected_by = auth.uid() AND rejected_at IS NOT NULL
        AND approved_by IS NULL AND approved_at IS NULL
        AND approval_signature_data_url IS NULL)
      OR
      (permit_status = 'voided' AND status = 'باطل'
        AND NULLIF(btrim(void_reason), '') IS NOT NULL
        AND voided_by = auth.uid() AND voided_at IS NOT NULL
        AND approved_by IS NOT NULL AND approved_at IS NOT NULL
        AND approval_signature_data_url IS NOT NULL)
    )
  );

-- A trigger enforces which columns each role may change. This avoids exposing a
-- SECURITY DEFINER approval RPC in the public API schema.
CREATE OR REPLACE FUNCTION public.enforce_taxi_permit_workflow_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_signature text;
  v_is_admin boolean;
BEGIN
  v_role := public.current_app_role();
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'admin'
      AND p.is_active
      AND p.approval_status = 'approved'
  ) INTO v_is_admin;

  IF OLD.permit_status = 'legacy' AND (v_role IN ('manager','expert') OR v_is_admin) AND NEW.permit_status = 'legacy' THEN
    RETURN NEW;
  ELSIF v_role = 'expert' OR (v_is_admin AND OLD.permit_status IN ('draft','rejected')) THEN
    IF NOT v_is_admin AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved' AND p.is_license_expert = true AND p.is_disciplinary_committee = false
    ) THEN
      RAISE EXCEPTION 'فقط کارشناس صدور پروانه مجاز به ویرایش پیش‌نویس است';
    END IF;
    IF OLD.permit_status = 'rejected' THEN
      NEW.rejection_reason := NULL;
      NEW.rejected_by := NULL;
      NEW.rejected_at := NULL;
    END IF;
    IF OLD.permit_status NOT IN ('draft','rejected')
       OR OLD.issued_by IS DISTINCT FROM auth.uid()
       OR NEW.status IS DISTINCT FROM 'پیش‌نویس'
       OR NEW.permit_status NOT IN ('draft','rejected','submitted')
       OR NEW.issued_by IS DISTINCT FROM auth.uid()
       OR NEW.approved_by IS NOT NULL
       OR NEW.approved_at IS NOT NULL
       OR NEW.approval_signature_data_url IS NOT NULL
       OR NEW.rejection_reason IS NOT NULL
       OR NEW.rejected_by IS NOT NULL
       OR NEW.rejected_at IS NOT NULL
       OR (to_jsonb(NEW) - ARRAY['permit_status','status','submitted_at','rejection_reason','rejected_by','rejected_at','workflow_history'])
          IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['permit_status','status','submitted_at','rejection_reason','rejected_by','rejected_at','workflow_history']) THEN
      RAISE EXCEPTION 'کارشناس فقط می‌تواند پیش‌نویس خود را ویرایش یا برای مدیر ارسال کند';
    END IF;
    IF OLD.permit_status = 'rejected' THEN
      NEW.workflow_history := COALESCE(OLD.workflow_history, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'action', 'correction_started', 'actor_id', auth.uid(), 'at', now(), 'reason', OLD.rejection_reason
        ));
    END IF;
    IF NEW.permit_status = 'submitted' THEN
      NEW.submitted_at := now();
      NEW.workflow_history := COALESCE(NEW.workflow_history, OLD.workflow_history, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'action', 'submitted', 'actor_id', auth.uid(), 'at', now()
        ));
    END IF;
    RETURN NEW;
  ELSIF v_role = 'manager' THEN
    IF OLD.permit_status = 'approved' THEN
      IF NEW.permit_status <> 'voided'
         OR OLD.issued_by IS NOT DISTINCT FROM (SELECT auth.uid())
         OR NEW.status IS DISTINCT FROM 'باطل'
         OR NULLIF(btrim(NEW.void_reason), '') IS NULL
         OR length(NEW.void_reason) > 2000
         OR EXISTS (SELECT 1 FROM public.licenses replacement WHERE replacement.replaces_license_id = OLD.id)
         OR (to_jsonb(NEW) - ARRAY['permit_status','status','void_reason','voided_by','voided_at','workflow_history'])
            IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['permit_status','status','void_reason','voided_by','voided_at','workflow_history']) THEN
        RAISE EXCEPTION 'ابطال فقط برای پروانه تأییدشده، با علت و پیش از صدور جایگزین مجاز است';
      END IF;
      NEW.voided_by := auth.uid();
      NEW.voided_at := now();
      NEW.workflow_history := COALESCE(OLD.workflow_history, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'action', 'voided', 'actor_id', auth.uid(), 'at', now(), 'reason', NEW.void_reason
        ));
      RETURN NEW;
    END IF;

    IF OLD.permit_status <> 'submitted'
       OR OLD.issued_by IS NOT DISTINCT FROM (SELECT auth.uid())
       OR NEW.permit_status NOT IN ('approved','rejected')
       OR (to_jsonb(NEW) - ARRAY['permit_status','status','rejection_reason','rejected_by','rejected_at','approved_by','approved_at','approval_signature_data_url','workflow_history'])
          IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['permit_status','status','rejection_reason','rejected_by','rejected_at','approved_by','approved_at','approval_signature_data_url','workflow_history']) THEN
      RAISE EXCEPTION 'مدیر فقط مجاز به تأیید یا بازگشت پروانه ارسالی است و نمی‌تواند مشخصات آن را ویرایش کند';
    END IF;

    IF NEW.permit_status = 'approved' THEN
      IF NEW.status IS DISTINCT FROM 'معتبر' OR NEW.rejection_reason IS NOT NULL THEN
        RAISE EXCEPTION 'وضعیت یا علت پرونده برای تأیید معتبر نیست';
      END IF;
      SELECT p.signature_data_url INTO v_signature
      FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.role = 'manager';
      IF v_signature IS NULL OR length(v_signature) < 40
         OR v_signature NOT LIKE 'data:image/%' THEN
        RAISE EXCEPTION 'امضای معتبر مدیر برای تأیید پروانه لازم است';
      END IF;
      NEW.approved_by := auth.uid();
      NEW.approved_at := now();
      NEW.approval_signature_data_url := v_signature;
      NEW.rejected_by := NULL;
      NEW.rejected_at := NULL;
      NEW.workflow_history := COALESCE(OLD.workflow_history, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'action', CASE WHEN NEW.replaces_license_id IS NOT NULL THEN 'replacement_approved' ELSE 'approved' END,
          'actor_id', auth.uid(), 'at', now()
        ));
    ELSE
      IF NEW.status IS DISTINCT FROM 'نیازمند اصلاح'
         OR NULLIF(btrim(NEW.rejection_reason), '') IS NULL
         OR length(NEW.rejection_reason) > 2000 THEN
        RAISE EXCEPTION 'برای بازگشت پروانه، علت اصلاح معتبر الزامی است';
      END IF;
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
      NEW.approval_signature_data_url := NULL;
      NEW.rejected_by := auth.uid();
      NEW.rejected_at := now();
      NEW.workflow_history := COALESCE(OLD.workflow_history, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'action', 'returned_for_correction', 'actor_id', auth.uid(), 'at', now(), 'reason', NEW.rejection_reason
        ));
    END IF;
    RETURN NEW;
  ELSIF v_role = 'driver' AND OLD.permit_status = 'legacy' THEN
    -- Preserve the driver's existing pending-upload edit flow, but do not let
    -- a driver mutate administrative/approval metadata on a legacy row.
    IF OLD.status IS DISTINCT FROM 'در حال بررسی'
       OR NEW.status IS DISTINCT FROM 'در حال بررسی'
       OR NEW.driver_id IS DISTINCT FROM OLD.driver_id
       OR (to_jsonb(NEW) - ARRAY['kind','number','issued_on','expires_on','file_path'])
          IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['kind','number','issued_on','expires_on','file_path']) THEN
      RAISE EXCEPTION 'راننده فقط مجاز به اصلاح مشخصات و فایل پروانه در انتظار بررسی خود است';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'اجازه ویرایش این پروانه را ندارید';
END;
$$;

DROP TRIGGER IF EXISTS enforce_taxi_permit_workflow_update ON public.licenses;
CREATE TRIGGER enforce_taxi_permit_workflow_update
  BEFORE UPDATE ON public.licenses
  FOR EACH ROW EXECUTE FUNCTION public.enforce_taxi_permit_workflow_update();

REVOKE ALL ON FUNCTION public.enforce_taxi_permit_workflow_update() FROM PUBLIC, anon;

-- Security review hardening: the existing public referral RPC runs as SECURITY
-- DEFINER, so it must independently enforce committee boundaries and preserve
-- the separate outgoing-letter approval lifecycle.
CREATE OR REPLACE FUNCTION public.create_letter_referral(
  p_letter_id uuid,
  p_referred_to uuid,
  p_action text,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_referral_id uuid;
  v_role text;
  v_direction text;
  v_status text;
BEGIN
  v_role := public.current_app_role();
  IF v_role IS NULL OR v_role NOT IN ('manager', 'expert') THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND p.role = v_role
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND (p.role = 'manager' OR COALESCE(p.is_disciplinary_committee, false) = false)
  ) THEN
    RAISE EXCEPTION 'اعضای کمیته انضباطی مجاز به ارجاع مکاتبات دبیرخانه نیستند.' USING ERRCODE = '42501';
  END IF;

  IF p_referred_to IS NULL OR p_referred_to = auth.uid()
     OR NOT EXISTS (
       SELECT 1 FROM public.profiles p
       WHERE p.user_id = p_referred_to
         AND p.role IN ('manager', 'expert')
         AND p.is_active = true
         AND p.approval_status = 'approved'
         AND (p.role = 'manager' OR COALESCE(p.is_disciplinary_committee, false) = false)
     ) THEN
    RAISE EXCEPTION 'گیرنده ارجاع باید کارمند فعال دبیرخانه و غیرعضو کمیته باشد.' USING ERRCODE = '23514';
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('review', 'follow-up', 'signature') THEN
    RAISE EXCEPTION 'نوع ارجاع معتبر نیست.' USING ERRCODE = '22023';
  END IF;
  IF p_note IS NOT NULL AND length(p_note) > 2000 THEN
    RAISE EXCEPTION 'توضیح ارجاع بیش از حد مجاز است.' USING ERRCODE = '22023';
  END IF;

  SELECT l.direction, l.status INTO v_direction, v_status
  FROM public.letters l
  WHERE l.id = p_letter_id
    AND l.deleted_at IS NULL
    AND l.status NOT IN ('امضا شده', 'مختومه')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه پیدا نشد، حذف شده، مختومه است یا قبلاً امضا شده است.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing'
     AND v_status IN ('صادر شده', 'در انتظار پاسخ')
     AND p_action <> 'follow-up' THEN
    RAISE EXCEPTION 'پس از صدور نامه، فقط ارجاع برای پیگیری مجاز است.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.letter_referrals (letter_id, referred_to, action, note, created_by)
  VALUES (p_letter_id, p_referred_to, p_action, NULLIF(btrim(p_note), ''), auth.uid())
  RETURNING id INTO v_referral_id;

  -- Incoming letters use the legacy referral status. Outgoing letters retain
  -- their expert/manager approval status and are gated by pending referrals.
  IF v_direction <> 'outgoing' THEN
    UPDATE public.letters SET status = 'ارجاع شده' WHERE id = p_letter_id;
  END IF;
  RETURN v_referral_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_letter_referral(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_letter_referral(uuid, uuid, text, text) TO authenticated;

-- An outgoing letter cannot be sent to the manager or signed while any
-- assigned referral remains pending. Direct expert review without referrals
-- remains a supported path.
CREATE OR REPLACE FUNCTION public.prevent_outgoing_approval_with_pending_referrals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.direction = 'outgoing'
     AND NEW.status IN ('در انتظار تأیید مدیر', 'امضا شده')
     AND EXISTS (
       SELECT 1 FROM public.letter_referrals r
       WHERE r.letter_id = NEW.id AND r.status = 'pending'
     ) THEN
    RAISE EXCEPTION 'تا تکمیل همه ارجاع‌های کارشناسی، نامه خروجی قابل ارسال به مدیر یا امضا نیست.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_outgoing_approval_with_pending_referrals() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prevent_outgoing_approval_with_pending_referrals ON public.letters;
CREATE TRIGGER prevent_outgoing_approval_with_pending_referrals
  BEFORE UPDATE OF status ON public.letters
  FOR EACH ROW EXECUTE FUNCTION public.prevent_outgoing_approval_with_pending_referrals();

