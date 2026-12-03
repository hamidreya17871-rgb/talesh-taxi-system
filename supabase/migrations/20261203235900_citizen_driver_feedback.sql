-- Public directory exposes only official taxi identifiers and driver display names.
CREATE OR REPLACE VIEW public.citizen_public_taxi_drivers
WITH (security_barrier = true)
AS
SELECT DISTINCT
  d.id,
  d.name,
  v.plate,
  v.taxi_row_no
FROM public.drivers AS d
JOIN public.vehicles AS v ON v.driver_id = d.id
WHERE d.status = 'فعال'
  AND v.status = 'فعال'
  AND NULLIF(btrim(d.name), '') IS NOT NULL;

GRANT SELECT ON public.citizen_public_taxi_drivers TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.citizen_driver_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  feedback_type text NOT NULL CHECK (feedback_type IN ('نظر', 'انتقاد', 'پیشنهاد')),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 2000),
  status text NOT NULL DEFAULT 'دریافت‌شده'
    CHECK (status IN ('دریافت‌شده', 'در حال بررسی', 'تأییدشده', 'ردشده')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  staff_note text
);

ALTER TABLE public.citizen_driver_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.citizen_driver_feedback FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.citizen_driver_feedback TO anon;
GRANT SELECT, UPDATE ON public.citizen_driver_feedback TO authenticated;

DROP POLICY IF EXISTS citizen_submit_driver_feedback ON public.citizen_driver_feedback;
CREATE POLICY citizen_submit_driver_feedback
  ON public.citizen_driver_feedback
  FOR INSERT TO anon
  WITH CHECK (
    status = 'دریافت‌شده'
    AND reviewed_at IS NULL
    AND reviewed_by IS NULL
    AND staff_note IS NULL
  );

DROP POLICY IF EXISTS staff_read_citizen_driver_feedback ON public.citizen_driver_feedback;
CREATE POLICY staff_read_citizen_driver_feedback
  ON public.citizen_driver_feedback
  FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('manager', 'expert'));

DROP POLICY IF EXISTS staff_update_citizen_driver_feedback ON public.citizen_driver_feedback;
CREATE POLICY staff_update_citizen_driver_feedback
  ON public.citizen_driver_feedback
  FOR UPDATE TO authenticated
  USING (public.current_app_role() IN ('manager', 'expert'))
  WITH CHECK (public.current_app_role() IN ('manager', 'expert'));

CREATE INDEX IF NOT EXISTS citizen_driver_feedback_driver_created_idx
  ON public.citizen_driver_feedback (driver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS citizen_driver_feedback_status_created_idx
  ON public.citizen_driver_feedback (status, created_at DESC);
