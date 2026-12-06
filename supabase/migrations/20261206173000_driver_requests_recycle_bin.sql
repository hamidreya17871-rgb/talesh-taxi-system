-- Soft-delete driver correspondence and requests. Only active organization managers
-- and system administrators may archive or restore these records. Attachments remain intact.
ALTER TABLE public.driver_requests
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES public.profiles(user_id);

CREATE INDEX IF NOT EXISTS driver_requests_deleted_at_created_at_idx
  ON public.driver_requests (deleted_at, created_at DESC);

CREATE OR REPLACE FUNCTION public.archive_driver_request_to_recycle_bin(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.user_id = v_actor
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF v_role IS NULL OR v_role NOT IN ('manager', 'admin') THEN
    RAISE EXCEPTION 'حذف مکاتبات و درخواست‌های رانندگان فقط برای مدیر سازمان و مدیرکل سامانه مجاز است.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.driver_requests
  SET deleted_at = now(), deleted_by = v_actor, updated_at = now()
  WHERE id = p_request_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'درخواست پیدا نشد یا قبلاً حذف شده است.' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_driver_request_from_recycle_bin(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.user_id = v_actor
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF v_role IS NULL OR v_role NOT IN ('manager', 'admin') THEN
    RAISE EXCEPTION 'بازیابی مکاتبات و درخواست‌های رانندگان فقط برای مدیر سازمان و مدیرکل سامانه مجاز است.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.driver_requests
  SET deleted_at = NULL, deleted_by = NULL, updated_at = now()
  WHERE id = p_request_id AND deleted_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'درخواست در سطل بازیافت پیدا نشد.' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_driver_request_to_recycle_bin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_driver_request_from_recycle_bin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_driver_request_to_recycle_bin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_driver_request_from_recycle_bin(uuid) TO authenticated;
