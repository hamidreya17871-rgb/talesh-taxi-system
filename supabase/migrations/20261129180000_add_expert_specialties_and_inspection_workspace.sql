/*
  Add distinct expert designations and expose a dedicated organization inspection workspace.
  Existing account roles remain unchanged: specialist designations are capabilities on expert profiles.
*/
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_organization_inspector boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_license_expert boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_secretariat_expert boolean NOT NULL DEFAULT false;

GRANT UPDATE (is_organization_inspector, is_license_expert, is_secretariat_expert) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS profiles_select_own_or_manager ON public.profiles;
CREATE POLICY profiles_select_own_or_manager
  ON public.profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.current_app_role() IN ('manager','admin'));

DROP POLICY IF EXISTS manager_assign_organization_expert_specialties ON public.profiles;
CREATE POLICY manager_assign_organization_expert_specialties
  ON public.profiles FOR UPDATE TO authenticated
  USING (public.current_app_role() IN ('manager','admin'))
  WITH CHECK (public.current_app_role() IN ('manager','admin'));

DROP POLICY IF EXISTS organization_inspector_read_reports ON public.line_violation_reports;
CREATE POLICY organization_inspector_read_reports
  ON public.line_violation_reports FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_organization_inspector
        AND COALESCE(p.is_disciplinary_committee, false) = false
    )
  );

DROP POLICY IF EXISTS organization_inspector_update_reports ON public.line_violation_reports;
CREATE POLICY organization_inspector_update_reports
  ON public.line_violation_reports FOR UPDATE TO authenticated
  USING (
    status NOT IN ('ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی','مختومه')
    AND (
      public.current_app_role() IN ('manager','admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_organization_inspector
        AND COALESCE(p.is_disciplinary_committee, false) = false
      )
    )
  )
  WITH CHECK (
    status IN ('ارسال‌شده','دریافت توسط بازرس سازمان','در حال بررسی','سازش انجام شد','در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع','ارجاع به کمیته انضباطی')
    AND (
      public.current_app_role() IN ('manager','admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_organization_inspector
        AND COALESCE(p.is_disciplinary_committee, false) = false
      )
    )
    AND committee_decision IS NULL
    AND committee_decided_by IS NULL
    AND committee_decided_at IS NULL
    AND (
      status NOT IN ('در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع','ارجاع به کمیته انضباطی')
      OR (settlement_attempted_at IS NOT NULL AND length(trim(coalesce(settlement_note,''))) >= 5)
    )
    AND (status <> 'ارجاع به کمیته انضباطی' OR committee_referred_at IS NOT NULL)
  );

DROP POLICY IF EXISTS staff_read_citizen_violation_reports ON public.citizen_violation_reports;
CREATE POLICY staff_read_citizen_violation_reports
  ON public.citizen_violation_reports FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_organization_inspector
        AND COALESCE(p.is_disciplinary_committee, false) = false
    )
  );

DROP POLICY IF EXISTS staff_update_citizen_violation_reports ON public.citizen_violation_reports;
CREATE POLICY staff_update_citizen_violation_reports
  ON public.citizen_violation_reports FOR UPDATE TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_organization_inspector
        AND COALESCE(p.is_disciplinary_committee, false) = false
    )
  )
  WITH CHECK (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_organization_inspector
        AND COALESCE(p.is_disciplinary_committee, false) = false
    )
  );
