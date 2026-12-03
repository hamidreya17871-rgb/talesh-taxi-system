-- Allow anonymous visitors to read only public-approved driver feedback.
-- Column-level grants deliberately exclude reviewer identity and internal staff notes.
REVOKE SELECT ON public.citizen_driver_feedback FROM anon;
GRANT SELECT (id, driver_id, rating, feedback_type, message, created_at)
  ON public.citizen_driver_feedback TO anon;

DROP POLICY IF EXISTS citizen_read_approved_driver_feedback
  ON public.citizen_driver_feedback;

CREATE POLICY citizen_read_approved_driver_feedback
  ON public.citizen_driver_feedback
  FOR SELECT TO anon
  USING (status = 'تأییدشده');
