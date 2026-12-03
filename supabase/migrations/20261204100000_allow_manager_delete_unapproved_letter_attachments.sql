-- Permit managers to delete only attachments belonging to an active, unapproved letter.
-- This does not grant delete access to general archive files in the same bucket.
DROP POLICY IF EXISTS manager_delete_unapproved_letter_attachments ON storage.objects;

CREATE POLICY manager_delete_unapproved_letter_attachments
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'archive-documents'
    AND (storage.foldername(name))[1] = 'letters'
    AND public.current_app_role() = 'manager'
    AND EXISTS (
      SELECT 1
      FROM public.letter_attachments AS a
      JOIN public.letters AS l ON l.id = a.letter_id
      WHERE a.storage_path = storage.objects.name
        AND a.letter_id::text = (storage.foldername(storage.objects.name))[2]
        AND l.deleted_at IS NULL
        AND l.manager_signed_at IS NULL
        AND l.status NOT IN ('امضا شده', 'صادر شده', 'در انتظار پاسخ', 'مختومه')
    )
  );
