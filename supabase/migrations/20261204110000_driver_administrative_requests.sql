-- Driver administrative requests: additive schema, isolated from existing letters and accounts.
CREATE TABLE IF NOT EXISTS public.driver_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 2 AND 200),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 2 AND 10000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'answered', 'rejected')),
  response text,
  responded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (status IN ('pending', 'in_review') AND responded_by IS NULL AND responded_at IS NULL)
    OR (status IN ('answered', 'rejected') AND responded_by IS NOT NULL AND responded_at IS NOT NULL AND response IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS driver_requests_user_created_idx ON public.driver_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS driver_requests_status_created_idx ON public.driver_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.driver_request_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.driver_requests(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  file_size bigint NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  uploaded_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS driver_request_attachments_request_idx ON public.driver_request_attachments(request_id);

ALTER TABLE public.driver_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_request_attachments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.driver_requests, public.driver_request_attachments FROM anon, PUBLIC;
GRANT SELECT, INSERT ON public.driver_requests TO authenticated;
GRANT UPDATE (status, response, responded_by, responded_at, updated_at) ON public.driver_requests TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.driver_request_attachments TO authenticated;

DROP POLICY IF EXISTS driver_requests_select_own ON public.driver_requests;
CREATE POLICY driver_requests_select_own ON public.driver_requests
  FOR SELECT TO authenticated USING (user_id = auth.uid() AND driver_id = public.current_driver_id());

DROP POLICY IF EXISTS driver_requests_insert_own ON public.driver_requests;
CREATE POLICY driver_requests_insert_own ON public.driver_requests
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid()
    AND driver_id = public.current_driver_id()
    AND public.current_app_role() = 'driver'
    AND status = 'pending'
    AND response IS NULL
    AND responded_by IS NULL
    AND responded_at IS NULL
  );

DROP POLICY IF EXISTS driver_requests_staff_select ON public.driver_requests;
CREATE POLICY driver_requests_staff_select ON public.driver_requests
  FOR SELECT TO authenticated USING (public.current_app_role() IN ('admin', 'manager', 'expert'));

DROP POLICY IF EXISTS driver_requests_staff_update ON public.driver_requests;
CREATE POLICY driver_requests_staff_update ON public.driver_requests
  FOR UPDATE TO authenticated
  USING (public.current_app_role() IN ('admin', 'manager', 'expert') AND status IN ('pending', 'in_review'))
  WITH CHECK (
    public.current_app_role() IN ('admin', 'manager', 'expert')
    AND (
      (status = 'in_review' AND responded_by IS NULL AND responded_at IS NULL)
      OR (status IN ('answered', 'rejected') AND responded_by = auth.uid() AND responded_at IS NOT NULL AND response IS NOT NULL)
    )
  );

DROP POLICY IF EXISTS driver_request_attachments_select_own_or_staff ON public.driver_request_attachments;
CREATE POLICY driver_request_attachments_select_own_or_staff ON public.driver_request_attachments
  FOR SELECT TO authenticated USING (
    public.current_app_role() IN ('admin', 'manager', 'expert')
    OR EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id = request_id AND r.user_id = auth.uid() AND r.driver_id = public.current_driver_id()
    )
  );

DROP POLICY IF EXISTS driver_request_attachments_insert_own ON public.driver_request_attachments;
CREATE POLICY driver_request_attachments_insert_own ON public.driver_request_attachments
  FOR INSERT TO authenticated WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id = request_id AND r.user_id = auth.uid() AND r.driver_id = public.current_driver_id() AND r.status = 'pending'
    )
  );

DROP POLICY IF EXISTS driver_request_attachments_delete_own_pending ON public.driver_request_attachments;
CREATE POLICY driver_request_attachments_delete_own_pending ON public.driver_request_attachments
  FOR DELETE TO authenticated USING (
    public.current_app_role() IN ('admin', 'manager', 'expert')
    OR EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id = request_id AND r.user_id = auth.uid() AND r.status = 'pending'
    )
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('driver-request-files', 'driver-request-files', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 10485760, allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png'];

DROP POLICY IF EXISTS driver_request_files_upload_own ON storage.objects;
CREATE POLICY driver_request_files_upload_own ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'driver-request-files'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id::text = (storage.foldername(name))[2]
        AND r.user_id = auth.uid()
        AND r.status = 'pending'
    )
  );

DROP POLICY IF EXISTS driver_request_files_read_own_or_staff ON storage.objects;
CREATE POLICY driver_request_files_read_own_or_staff ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'driver-request-files'
    AND (
      public.current_app_role() IN ('admin', 'manager', 'expert')
      OR EXISTS (
        SELECT 1 FROM public.driver_requests r
        WHERE r.id::text = (storage.foldername(name))[2] AND r.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS driver_request_files_delete_own_or_staff ON storage.objects;
CREATE POLICY driver_request_files_delete_own_or_staff ON storage.objects
  FOR DELETE TO authenticated USING (
    bucket_id = 'driver-request-files'
    AND (
      public.current_app_role() IN ('admin', 'manager', 'expert')
      OR EXISTS (
        SELECT 1 FROM public.driver_requests r
        WHERE r.id::text = (storage.foldername(name))[2] AND r.user_id = auth.uid() AND r.status = 'pending'
      )
    )
  );
