-- Organization-wide announcements: circulars, resolutions, fare lists and notices.
CREATE TABLE IF NOT EXISTS public.organization_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 180),
  category text NOT NULL CHECK (category IN ('بخشنامه','مصوبه','لیست کرایه','اطلاعیه','سایر')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 12000),
  attachment_path text,
  attachment_name text,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  published_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CONSTRAINT announcement_attachment_pair CHECK (
    (attachment_path IS NULL AND attachment_name IS NULL)
    OR (attachment_path IS NOT NULL AND attachment_name IS NOT NULL)
  ),
  CONSTRAINT announcement_published_metadata CHECK (
    (status = 'draft' AND published_at IS NULL AND published_by IS NULL)
    OR (status = 'published' AND published_at IS NOT NULL AND published_by IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS organization_announcements_status_date_idx
  ON public.organization_announcements (status, published_at DESC);

ALTER TABLE public.organization_announcements ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.organization_announcements TO authenticated;

DROP POLICY IF EXISTS announcement_read_staff_or_published_driver ON public.organization_announcements;
CREATE POLICY announcement_read_staff_or_published_driver
ON public.organization_announcements FOR SELECT TO authenticated
USING (
  public.current_app_role() IN ('manager','admin','expert')
  OR (public.current_app_role() = 'driver' AND status = 'published')
);

DROP POLICY IF EXISTS announcement_publish_manager_admin ON public.organization_announcements;
CREATE POLICY announcement_publish_manager_admin
ON public.organization_announcements FOR INSERT TO authenticated
WITH CHECK (
  public.current_app_role() IN ('manager','admin')
  AND created_by = (SELECT auth.uid())
  AND (
    (status = 'draft' AND published_by IS NULL AND published_at IS NULL)
    OR (status = 'published' AND published_by = (SELECT auth.uid()) AND published_at IS NOT NULL)
  )
);

DROP POLICY IF EXISTS announcement_delete_manager_admin ON public.organization_announcements;
CREATE POLICY announcement_delete_manager_admin
ON public.organization_announcements FOR DELETE TO authenticated
USING (public.current_app_role() IN ('manager','admin'));

-- Private files attached to circulars, resolutions and fare lists.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'organization-announcements',
  'organization-announcements',
  false,
  20971520,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS announcement_files_read_authorized ON storage.objects;
CREATE POLICY announcement_files_read_authorized ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'organization-announcements'
  AND (
    public.current_app_role() IN ('manager','admin','expert')
    OR (
      public.current_app_role() = 'driver'
      AND EXISTS (
        SELECT 1 FROM public.organization_announcements a
        WHERE a.attachment_path = name AND a.status = 'published'
      )
    )
  )
);

DROP POLICY IF EXISTS announcement_files_insert_manager_admin ON storage.objects;
CREATE POLICY announcement_files_insert_manager_admin ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'organization-announcements'
  AND public.current_app_role() IN ('manager','admin')
);

DROP POLICY IF EXISTS announcement_files_delete_manager_admin ON storage.objects;
CREATE POLICY announcement_files_delete_manager_admin ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'organization-announcements'
  AND public.current_app_role() IN ('manager','admin')
);
