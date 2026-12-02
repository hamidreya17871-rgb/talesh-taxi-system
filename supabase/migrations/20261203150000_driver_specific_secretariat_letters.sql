-- Official one-to-one Secretariat letters for drivers.
-- A driver can read only letters explicitly addressed to their own driver record,
-- and only after the manager has signed and the Secretariat has recorded dispatch.

ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS driver_id uuid REFERENCES public.drivers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS letters_driver_sent_idx
  ON public.letters (driver_id, sent_at DESC)
  WHERE driver_id IS NOT NULL;

DROP POLICY IF EXISTS driver_select_own_issued_letters ON public.letters;
CREATE POLICY driver_select_own_issued_letters ON public.letters
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() = 'driver'
    AND driver_id = public.current_driver_id()
    AND direction = 'outgoing'
    AND manager_signed_at IS NOT NULL
    AND sent_at IS NOT NULL
    AND status IN ('صادر شده', 'در انتظار پاسخ', 'مختومه')
  );

CREATE TABLE IF NOT EXISTS public.letter_delivery_reads (
  letter_id uuid NOT NULL REFERENCES public.letters(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (letter_id, driver_id)
);

ALTER TABLE public.letter_delivery_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.letter_delivery_reads FROM anon, PUBLIC;
GRANT SELECT, INSERT ON TABLE public.letter_delivery_reads TO authenticated;

DROP POLICY IF EXISTS driver_select_own_letter_reads ON public.letter_delivery_reads;
CREATE POLICY driver_select_own_letter_reads ON public.letter_delivery_reads
  FOR SELECT TO authenticated
  USING (
    driver_id = public.current_driver_id()
    AND public.current_app_role() = 'driver'
  );

DROP POLICY IF EXISTS driver_insert_own_letter_reads ON public.letter_delivery_reads;
CREATE POLICY driver_insert_own_letter_reads ON public.letter_delivery_reads
  FOR INSERT TO authenticated
  WITH CHECK (
    driver_id = public.current_driver_id()
    AND public.current_app_role() = 'driver'
    AND EXISTS (
      SELECT 1
      FROM public.letters l
      WHERE l.id = letter_id
        AND l.driver_id = public.current_driver_id()
        AND l.direction = 'outgoing'
        AND l.manager_signed_at IS NOT NULL
        AND l.sent_at IS NOT NULL
        AND l.status IN ('صادر شده', 'در انتظار پاسخ', 'مختومه')
    )
  );

DROP POLICY IF EXISTS staff_select_letter_reads ON public.letter_delivery_reads;
CREATE POLICY staff_select_letter_reads ON public.letter_delivery_reads
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager', 'expert')
  );

DROP POLICY IF EXISTS driver_select_own_issued_letter_attachments ON public.letter_attachments;
CREATE POLICY driver_select_own_issued_letter_attachments ON public.letter_attachments
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() = 'driver'
    AND EXISTS (
      SELECT 1
      FROM public.letters l
      WHERE l.id = letter_attachments.letter_id
        AND l.driver_id = public.current_driver_id()
        AND l.direction = 'outgoing'
        AND l.manager_signed_at IS NOT NULL
        AND l.sent_at IS NOT NULL
        AND l.status IN ('صادر شده', 'در انتظار پاسخ', 'مختومه')
    )
  );

DROP POLICY IF EXISTS driver_read_own_issued_letter_files ON storage.objects;
CREATE POLICY driver_read_own_issued_letter_files ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'archive-documents'
    AND (storage.foldername(name))[1] = 'letters'
    AND EXISTS (
      SELECT 1
      FROM public.letters l
      WHERE l.id::text = (storage.foldername(name))[2]
        AND l.driver_id = public.current_driver_id()
        AND l.direction = 'outgoing'
        AND l.manager_signed_at IS NOT NULL
        AND l.sent_at IS NOT NULL
        AND l.status IN ('صادر شده', 'در انتظار پاسخ', 'مختومه')
      AND public.current_app_role() = 'driver'
    )
  );

CREATE OR REPLACE FUNCTION public.notify_driver_of_issued_secretariat_letter()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $
BEGIN
  IF NEW.direction = 'outgoing'
     AND NEW.driver_id IS NOT NULL
     AND NEW.manager_signed_at IS NOT NULL
     AND NEW.sent_at IS NOT NULL
     AND NEW.status IN ('صادر شده', 'در انتظار پاسخ', 'مختومه')
     AND (
       OLD.status IS DISTINCT FROM NEW.status
       OR OLD.sent_at IS DISTINCT FROM NEW.sent_at
     ) THEN
    INSERT INTO public.driver_messages (sender_id, recipient_driver_id, body)
    VALUES (
      auth.uid(),
      NEW.driver_id,
      'نامه رسمی شماره ' || NEW.letter_no::text || ' با موضوع «' ||
      left(NEW.subject, 180) || '» در کارتابل نامه‌های رسمی شما قرار گرفت.'
    );
  END IF;
  RETURN NEW;
END;
$;

DROP TRIGGER IF EXISTS notify_driver_on_secretariat_letter_dispatch ON public.letters;
CREATE TRIGGER notify_driver_on_secretariat_letter_dispatch
AFTER UPDATE OF status, sent_at ON public.letters
FOR EACH ROW
EXECUTE FUNCTION public.notify_driver_of_issued_secretariat_letter();

COMMENT ON COLUMN public.letters.driver_id IS
  'Optional individual driver recipient for official outgoing Secretariat correspondence.';
