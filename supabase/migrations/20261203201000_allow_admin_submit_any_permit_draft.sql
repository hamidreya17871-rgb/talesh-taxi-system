-- Allow the system-wide admin to submit any draft/returned permit.
-- Designated license experts may submit only the permits they issued.
CREATE OR REPLACE FUNCTION public.submit_taxi_permit_for_approval(p_license_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_license public.licenses%ROWTYPE;
  v_is_admin boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'license_expert_required'; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'admin'
      AND p.is_active AND p.approval_status = 'approved'
  ) INTO v_is_admin;

  IF NOT v_is_admin AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.role = 'expert'
      AND p.is_active AND p.approval_status = 'approved'
      AND p.is_license_expert AND NOT p.is_disciplinary_committee
  ) THEN
    RAISE EXCEPTION 'license_expert_required';
  END IF;

  SELECT * INTO v_license
  FROM public.licenses
  WHERE id = p_license_id
  FOR UPDATE;

  IF NOT FOUND
     OR (NOT v_is_admin AND v_license.issued_by IS DISTINCT FROM auth.uid())
     OR v_license.permit_status NOT IN ('draft','rejected')
     OR NOT EXISTS (
       SELECT 1 FROM public.vehicles v
       WHERE v.id = v_license.vehicle_id
         AND v.driver_id = v_license.driver_id
     ) THEN
    RAISE EXCEPTION 'permit_not_submittable';
  END IF;

  UPDATE public.licenses
     SET permit_status = 'submitted',
         status = 'در انتظار تأیید مدیر',
         submitted_at = now(),
         rejection_reason = NULL,
         rejected_by = NULL,
         rejected_at = NULL,
         workflow_history = workflow_history || jsonb_build_array(
           jsonb_build_object('action','submitted','at',now(),'actor_id',auth.uid())
         )
   WHERE id = p_license_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_taxi_permit_for_approval(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_taxi_permit_for_approval(uuid) TO authenticated;
