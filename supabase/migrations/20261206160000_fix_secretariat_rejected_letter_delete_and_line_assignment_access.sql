-- Restrict letter archiving to organization manager and system administrator.
-- Add an auditable RPC so both roles can archive rejected/draft letters without
-- granting experts permission to update letter rows. Existing records remain intact.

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
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.user_id = v_actor
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF v_role IS NULL OR v_role NOT IN ('manager', 'admin') THEN
    RAISE EXCEPTION 'انتقال نامه به سطل بازیافت فقط برای مدیر سازمان و مدیرکل سامانه مجاز است.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_letter
  FROM public.letters
  WHERE id = p_letter_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه پیدا نشد یا قبلاً به سطل بازیافت منتقل شده است.' USING ERRCODE = 'P0002';
  END IF;

  IF v_letter.status IN ('امضا شده', 'صادر شده', 'در انتظار پاسخ', 'مختومه')
     OR v_letter.manager_signed_at IS NOT NULL THEN
    RAISE EXCEPTION 'نامه امضاشده، صادرشده یا مختومه قابل انتقال به سطل بازیافت نیست.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.letters
  SET deleted_at = now(), deleted_by = v_actor
  WHERE id = p_letter_id;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_letter_to_recycle_bin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_letter_to_recycle_bin(uuid) TO authenticated;

-- The system administrator needs the driver names shown in the taxi-line picker.
-- Managers and experts retain their existing staff_select_drivers policy.
DROP POLICY IF EXISTS taxi_lines_admin_read_drivers ON public.drivers;
CREATE POLICY taxi_lines_admin_read_drivers
  ON public.drivers
  FOR SELECT TO authenticated
  USING (public.current_app_role() = 'admin');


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
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.user_id = v_actor
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF v_role IS NULL OR v_role NOT IN ('manager', 'admin') THEN
    RAISE EXCEPTION 'بازیابی نامه فقط برای مدیر سازمان و مدیرکل سامانه مجاز است.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.letters
  SET deleted_at = NULL, deleted_by = NULL
  WHERE id = p_letter_id AND deleted_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه در سطل بازیافت پیدا نشد.' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_letter_from_recycle_bin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_letter_from_recycle_bin(uuid) TO authenticated;
