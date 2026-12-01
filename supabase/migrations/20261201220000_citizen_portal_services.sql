-- Public citizen portal: private status lookup, suggestions through the report channel,
-- lightweight service survey, and public read-only fare-list announcements.
ALTER TABLE public.citizen_violation_reports
  ADD COLUMN IF NOT EXISTS tracking_code text;

UPDATE public.citizen_violation_reports
SET tracking_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
WHERE tracking_code IS NULL;

ALTER TABLE public.citizen_violation_reports
  ALTER COLUMN tracking_code SET DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  ALTER COLUMN tracking_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS citizen_violation_reports_tracking_code_uidx
  ON public.citizen_violation_reports(tracking_code);

CREATE OR REPLACE FUNCTION public.lookup_citizen_report_status(
  p_tracking_code text,
  p_phone text
)
RETURNS TABLE(status text, created_at timestamptz, reviewed_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF char_length(trim(coalesce(p_tracking_code,''))) <> 10
     OR trim(coalesce(p_phone,'')) !~ '^09[0-9]{9}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT r.status, r.created_at, r.reviewed_at
  FROM public.citizen_violation_reports r
  WHERE r.tracking_code = upper(trim(p_tracking_code))
    AND r.phone = trim(p_phone)
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_citizen_report_status(text,text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_citizen_report_status(text,text) TO anon;

CREATE TABLE IF NOT EXISTS public.citizen_service_surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  topic text NOT NULL CHECK (topic IN ('رفتار رانندگان','کیفیت خودروها','نرخ کرایه','پاسخ‌گویی سازمان','رضایت کلی')),
  comment text CHECK (comment IS NULL OR char_length(trim(comment)) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.citizen_service_surveys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.citizen_service_surveys FROM PUBLIC, authenticated;
GRANT INSERT ON public.citizen_service_surveys TO anon;
GRANT SELECT ON public.citizen_service_surveys TO authenticated;

DROP POLICY IF EXISTS citizen_submit_service_survey ON public.citizen_service_surveys;
CREATE POLICY citizen_submit_service_survey
  ON public.citizen_service_surveys FOR INSERT TO anon
  WITH CHECK (
    rating BETWEEN 1 AND 5
    AND topic IN ('رفتار رانندگان','کیفیت خودروها','نرخ کرایه','پاسخ‌گویی سازمان','رضایت کلی')
    AND (comment IS NULL OR char_length(trim(comment)) <= 1000)
  );

DROP POLICY IF EXISTS staff_read_service_surveys ON public.citizen_service_surveys;
CREATE POLICY staff_read_service_surveys
  ON public.citizen_service_surveys FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND COALESCE(p.is_disciplinary_committee,false) = true
      )
    )
  );

GRANT SELECT ON public.organization_announcements TO anon;
DROP POLICY IF EXISTS public_read_published_fare_lists ON public.organization_announcements;
CREATE POLICY public_read_published_fare_lists
  ON public.organization_announcements FOR SELECT TO anon
  USING (category = 'لیست کرایه' AND status = 'published');

CREATE OR REPLACE FUNCTION public.submit_citizen_violation_report(
  p_full_name text,
  p_phone text,
  p_violation_type text,
  p_taxi_identifier text,
  p_location text,
  p_description text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tracking_code text;
BEGIN
  IF char_length(trim(coalesce(p_full_name,''))) NOT BETWEEN 2 AND 120
     OR trim(coalesce(p_phone,'')) !~ '^09[0-9]{9}$'
     OR p_violation_type NOT IN (
       'رفتار نامناسب راننده','دریافت کرایه غیرمجاز','عدم رعایت مقررات و مسیر',
       'وضعیت نامناسب خودرو','سوار نکردن مسافر','سایر موارد','پیشنهاد شهروندی'
     )
     OR char_length(trim(coalesce(p_taxi_identifier,''))) > 80
     OR char_length(trim(coalesce(p_location,''))) NOT BETWEEN 3 AND 240
     OR char_length(trim(coalesce(p_description,''))) NOT BETWEEN 10 AND 3000 THEN
    RAISE EXCEPTION 'Citizen report fields are invalid';
  END IF;

  IF NOT public.can_submit_citizen_violation_report(trim(p_phone)) THEN
    RAISE EXCEPTION 'تعداد گزارش‌های ثبت‌شده با این شماره بیش از حد مجاز است؛ بعداً دوباره تلاش کنید';
  END IF;

  INSERT INTO public.citizen_violation_reports(
    full_name, phone, violation_type, taxi_identifier, location, description
  ) VALUES (
    trim(p_full_name), trim(p_phone), p_violation_type,
    NULLIF(trim(coalesce(p_taxi_identifier,'')), ''),
    trim(p_location), trim(p_description)
  )
  RETURNING tracking_code INTO v_tracking_code;

  RETURN v_tracking_code;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_citizen_violation_report(text,text,text,text,text,text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_citizen_violation_report(text,text,text,text,text,text) TO anon;
