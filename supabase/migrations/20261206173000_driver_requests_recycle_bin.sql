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


-- Hide recycled correspondence from drivers and experts; managers/admins alone
-- can inspect the recycle bin and manage its retained attachments.
DROP POLICY IF EXISTS driver_requests_select_own ON public.driver_requests;
CREATE POLICY driver_requests_select_own ON public.driver_requests
FOR SELECT TO authenticated USING (
  deleted_at IS NULL AND user_id=auth.uid() AND driver_id=current_driver_id()
);

DROP POLICY IF EXISTS driver_requests_staff_select ON public.driver_requests;
CREATE POLICY driver_requests_staff_select ON public.driver_requests
FOR SELECT TO authenticated USING (
  current_app_role()='manager'
  OR (deleted_at IS NULL AND current_app_role()='expert')
);

DROP POLICY IF EXISTS driver_requests_staff_update ON public.driver_requests;
CREATE POLICY driver_requests_staff_update ON public.driver_requests
FOR UPDATE TO authenticated
USING (
  deleted_at IS NULL
  AND current_app_role() IN ('manager','expert')
  AND status IN ('pending','in_review')
)
WITH CHECK (
  deleted_at IS NULL
  AND current_app_role() IN ('manager','expert')
  AND (
    (status='in_review' AND responded_by IS NULL AND responded_at IS NULL)
    OR (status IN ('answered','rejected') AND responded_by=auth.uid()
        AND responded_at IS NOT NULL AND response IS NOT NULL)
  )
);

DROP POLICY IF EXISTS driver_request_attachments_select_own_or_staff ON public.driver_request_attachments;
CREATE POLICY driver_request_attachments_select_own_or_staff ON public.driver_request_attachments
FOR SELECT TO authenticated USING (
  current_app_role()='manager'
  OR EXISTS (
    SELECT 1 FROM public.driver_requests r
    WHERE r.id=driver_request_attachments.request_id AND r.deleted_at IS NULL
      AND current_app_role()='expert'
  )
  OR EXISTS (
    SELECT 1 FROM public.driver_requests r
    WHERE r.id=driver_request_attachments.request_id AND r.deleted_at IS NULL
      AND r.user_id=auth.uid() AND r.driver_id=current_driver_id()
  )
);

DROP POLICY IF EXISTS driver_request_attachments_delete_own_pending ON public.driver_request_attachments;
CREATE POLICY driver_request_attachments_delete_own_pending ON public.driver_request_attachments
FOR DELETE TO authenticated USING (
  current_app_role()='manager'
  OR EXISTS (
    SELECT 1 FROM public.driver_requests r
    WHERE r.id=driver_request_attachments.request_id AND r.deleted_at IS NULL
      AND r.user_id=auth.uid() AND r.status='pending'
  )
);

DROP POLICY IF EXISTS driver_request_attachments_insert_own ON public.driver_request_attachments;
CREATE POLICY driver_request_attachments_insert_own ON public.driver_request_attachments
FOR INSERT TO authenticated WITH CHECK (
  uploaded_by=auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.driver_requests r
    WHERE r.id=driver_request_attachments.request_id AND r.deleted_at IS NULL
      AND r.user_id=auth.uid() AND r.driver_id=current_driver_id()
      AND r.status='pending'
  )
);

DROP POLICY IF EXISTS driver_request_files_read_own_or_staff ON storage.objects;
CREATE POLICY driver_request_files_read_own_or_staff ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id='driver-request-files'
  AND (
    current_app_role()='manager'
    OR EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id::text=(storage.foldername(name))[2]
        AND r.deleted_at IS NULL
        AND (current_app_role()='expert' OR r.user_id=auth.uid())
    )
  )
);

DROP POLICY IF EXISTS driver_request_files_delete_own_or_staff ON storage.objects;
CREATE POLICY driver_request_files_delete_own_or_staff ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id='driver-request-files'
  AND (
    current_app_role()='manager'
    OR EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id::text=(storage.foldername(name))[2]
        AND r.deleted_at IS NULL AND r.user_id=auth.uid()
        AND r.status='pending'
    )
  )
);

DROP POLICY IF EXISTS driver_request_files_upload_own ON storage.objects;
CREATE POLICY driver_request_files_upload_own ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id='driver-request-files'
  AND (storage.foldername(name))[1]=auth.uid()::text
  AND EXISTS (
    SELECT 1 FROM public.driver_requests r
    WHERE r.id::text=(storage.foldername(name))[2]
      AND r.deleted_at IS NULL AND r.user_id=auth.uid()
      AND r.status='pending'
  )
);
