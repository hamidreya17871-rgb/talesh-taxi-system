/*
  Organization circulars.
  All approved authenticated users may view circular metadata and files.
  Only the system-wide administrator may upload or delete circulars.
*/
CREATE TABLE IF NOT EXISTS public.organization_circulars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  description text,
  file_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  uploaded_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS organization_circulars_created_at_idx
  ON public.organization_circulars (created_at DESC);

ALTER TABLE public.organization_circulars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_circulars FROM anon, PUBLIC;
GRANT SELECT, INSERT, DELETE ON public.organization_circulars TO authenticated;

DROP POLICY IF EXISTS authenticated_read_organization_circulars ON public.organization_circulars;
CREATE POLICY authenticated_read_organization_circulars
  ON public.organization_circulars FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.profiles AS p
    WHERE p.user_id = auth.uid() AND p.is_active AND p.approval_status = 'approved'
  ));

DROP POLICY IF EXISTS system_admin_upload_organization_circulars ON public.organization_circulars;
CREATE POLICY system_admin_upload_organization_circulars
  ON public.organization_circulars FOR INSERT TO authenticated
  WITH CHECK (public.is_system_admin() AND uploaded_by = auth.uid());

DROP POLICY IF EXISTS system_admin_delete_organization_circulars ON public.organization_circulars;
CREATE POLICY system_admin_delete_organization_circulars
  ON public.organization_circulars FOR DELETE TO authenticated
  USING (public.is_system_admin());

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('organization-circulars', 'organization-circulars', false, 15728640,
  ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 15728640,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png'];

DROP POLICY IF EXISTS authenticated_read_organization_circular_files ON storage.objects;
CREATE POLICY authenticated_read_organization_circular_files
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'organization-circulars' AND EXISTS (
    SELECT 1 FROM public.profiles AS p
    WHERE p.user_id = auth.uid() AND p.is_active AND p.approval_status = 'approved'
  ));

DROP POLICY IF EXISTS system_admin_upload_organization_circular_files ON storage.objects;
CREATE POLICY system_admin_upload_organization_circular_files
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'organization-circulars' AND public.is_system_admin());

DROP POLICY IF EXISTS system_admin_delete_organization_circular_files ON storage.objects;
CREATE POLICY system_admin_delete_organization_circular_files
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'organization-circulars' AND public.is_system_admin());
