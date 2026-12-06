/*
# Driver renewal document uploads

Drivers may upload supporting documents only to their own linked driver record.
Files remain private and can be read by the owning driver and authorized staff.
Existing document rows and files are preserved.
*/
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS file_path text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('driver-renewal-documents', 'driver-renewal-documents', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png'];

DROP POLICY IF EXISTS "driver_insert_own_renewal_document" ON public.documents;
CREATE POLICY "driver_insert_own_renewal_document"
ON public.documents FOR INSERT TO authenticated
WITH CHECK (
  driver_id = public.current_driver_id()
  AND file_path IS NOT NULL
  AND status = 'در انتظار بررسی'
);

DROP POLICY IF EXISTS "driver_upload_own_renewal_documents" ON storage.objects;
CREATE POLICY "driver_upload_own_renewal_documents"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'driver-renewal-documents'
  AND (storage.foldername(name))[1] = public.current_driver_id()::text
);

DROP POLICY IF EXISTS "driver_read_own_renewal_documents" ON storage.objects;
CREATE POLICY "driver_read_own_renewal_documents"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'driver-renewal-documents'
  AND (storage.foldername(name))[1] = public.current_driver_id()::text
);

DROP POLICY IF EXISTS "staff_read_renewal_documents" ON storage.objects;
CREATE POLICY "staff_read_renewal_documents"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'driver-renewal-documents'
  AND public.current_app_role() IN ('manager', 'expert')
);
