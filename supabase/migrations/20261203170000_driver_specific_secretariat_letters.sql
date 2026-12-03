-- Ensure the driver-facing Secretariat letter fields and read-only policies
-- are present even when the remote-only historical migration is not in the repo.
ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS driver_id uuid,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS sent_method text,
  ADD COLUMN IF NOT EXISTS delivery_receipt_path text;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.letters'::regclass
      AND conname = 'letters_driver_id_fkey'
  ) THEN
    ALTER TABLE public.letters
      ADD CONSTRAINT letters_driver_id_fkey
      FOREIGN KEY (driver_id) REFERENCES public.drivers(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.letters'::regclass
      AND conname = 'letters_sent_method_length_check'
  ) THEN
    ALTER TABLE public.letters
      ADD CONSTRAINT letters_sent_method_length_check
      CHECK (sent_method IS NULL OR char_length(sent_method) <= 120) NOT VALID;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS letters_driver_sent_idx
  ON public.letters (driver_id, sent_at DESC)
  WHERE driver_id IS NOT NULL;

GRANT SELECT ON public.letters, public.letter_attachments TO authenticated;

DROP POLICY IF EXISTS driver_select_own_issued_letters ON public.letters;
CREATE POLICY driver_select_own_issued_letters
ON public.letters FOR SELECT TO authenticated
USING (
  (SELECT public.current_app_role()) = 'driver'
  AND driver_id = (SELECT public.current_driver_id())
  AND direction = 'outgoing'
  AND manager_signed_at IS NOT NULL
  AND sent_at IS NOT NULL
  AND status IN ('صادر شده','در انتظار پاسخ','مختومه')
);

DROP POLICY IF EXISTS driver_select_own_issued_letter_attachments ON public.letter_attachments;
CREATE POLICY driver_select_own_issued_letter_attachments
ON public.letter_attachments FOR SELECT TO authenticated
USING (
  (SELECT public.current_app_role()) = 'driver'
  AND EXISTS (
    SELECT 1 FROM public.letters l
    WHERE l.id = letter_attachments.letter_id
      AND l.driver_id = (SELECT public.current_driver_id())
      AND l.direction = 'outgoing'
      AND l.manager_signed_at IS NOT NULL
      AND l.sent_at IS NOT NULL
      AND l.status IN ('صادر شده','در انتظار پاسخ','مختومه')
  )
);

DROP POLICY IF EXISTS driver_read_own_issued_letter_files ON storage.objects;
CREATE POLICY driver_read_own_issued_letter_files
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'archive-documents'
  AND (storage.foldername(name))[1] = 'letters'
  AND EXISTS (
    SELECT 1 FROM public.letters l
    WHERE l.id::text = (storage.foldername(name))[2]
      AND l.driver_id = (SELECT public.current_driver_id())
      AND l.direction = 'outgoing'
      AND l.manager_signed_at IS NOT NULL
      AND l.sent_at IS NOT NULL
      AND l.status IN ('صادر شده','در انتظار پاسخ','مختومه')
      AND (SELECT public.current_app_role()) = 'driver'
  )
);
