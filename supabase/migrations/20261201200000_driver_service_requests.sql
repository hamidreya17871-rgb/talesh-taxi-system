-- Driver service requests: certificate, vehicle change, appointments and welfare.
CREATE TABLE IF NOT EXISTS public.driver_service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  requester_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  request_type text NOT NULL CHECK (request_type IN ('گواهی','تعویض خودرو','نوبت مراجعه','خدمات رفاهی','سایر')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 10 AND 3000),
  desired_date date,
  status text NOT NULL DEFAULT 'ثبت‌شده'
    CHECK (status IN ('ثبت‌شده','در حال بررسی','تأیید شد','رد شد')),
  staff_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT driver_service_requests_decision_check CHECK (
    (status NOT IN ('تأیید شد','رد شد'))
    OR (decided_by IS NOT NULL AND decided_at IS NOT NULL AND char_length(trim(coalesce(staff_note,''))) >= 5)
  )
);

CREATE INDEX IF NOT EXISTS driver_service_requests_driver_created_idx
  ON public.driver_service_requests(driver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS driver_service_requests_status_created_idx
  ON public.driver_service_requests(status, created_at DESC);

ALTER TABLE public.driver_service_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_service_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.driver_service_requests TO authenticated;

DROP POLICY IF EXISTS driver_read_own_service_requests ON public.driver_service_requests;
CREATE POLICY driver_read_own_service_requests
  ON public.driver_service_requests FOR SELECT TO authenticated
  USING (driver_id = public.current_driver_id());

DROP POLICY IF EXISTS staff_read_driver_service_requests ON public.driver_service_requests;
CREATE POLICY staff_read_driver_service_requests
  ON public.driver_service_requests FOR SELECT TO authenticated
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

CREATE TABLE IF NOT EXISTS public.driver_service_request_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES public.driver_service_requests(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  old_status text,
  new_status text NOT NULL,
  note text NOT NULL CHECK (char_length(trim(note)) BETWEEN 5 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS driver_service_request_events_request_idx
  ON public.driver_service_request_events(request_id, created_at DESC);
ALTER TABLE public.driver_service_request_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_service_request_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.driver_service_request_events TO authenticated;

DROP POLICY IF EXISTS staff_read_driver_service_request_events ON public.driver_service_request_events;
CREATE POLICY staff_read_driver_service_request_events
  ON public.driver_service_request_events FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin','expert')
    AND (
      public.current_app_role() <> 'expert'
      OR NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND COALESCE(p.is_disciplinary_committee,false) = true
      )
    )
  );

CREATE OR REPLACE FUNCTION public.create_driver_service_request(
  p_request_type text,
  p_title text,
  p_description text,
  p_desired_date date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'driver'
     OR public.current_driver_id() IS NULL THEN
    RAISE EXCEPTION 'Only an authenticated linked driver may submit a service request';
  END IF;
  IF p_request_type NOT IN ('گواهی','تعویض خودرو','نوبت مراجعه','خدمات رفاهی','سایر') THEN
    RAISE EXCEPTION 'Invalid driver service request type';
  END IF;
  IF char_length(trim(coalesce(p_title,''))) NOT BETWEEN 3 AND 160
     OR char_length(trim(coalesce(p_description,''))) NOT BETWEEN 10 AND 3000 THEN
    RAISE EXCEPTION 'Request title or description length is invalid';
  END IF;

  INSERT INTO public.driver_service_requests(
    driver_id, requester_user_id, request_type, title, description, desired_date
  ) VALUES (
    public.current_driver_id(), auth.uid(), p_request_type,
    trim(p_title), trim(p_description), p_desired_date
  ) RETURNING id INTO v_id;

  INSERT INTO public.driver_service_request_events(
    request_id, actor_id, old_status, new_status, note
  ) VALUES (v_id, auth.uid(), NULL, 'ثبت‌شده', 'درخواست توسط راننده ثبت شد');

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_driver_service_request(
  p_request_id uuid,
  p_new_status text,
  p_staff_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_old_status text;
  v_is_committee boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  v_role := public.current_app_role();
  SELECT COALESCE(p.is_disciplinary_committee,false)
    INTO v_is_committee
  FROM public.profiles p
  WHERE p.user_id = (SELECT auth.uid());

  IF v_role NOT IN ('manager','admin','expert')
     OR (v_role = 'expert' AND v_is_committee) THEN
    RAISE EXCEPTION 'Not authorized to process driver service requests';
  END IF;
  IF char_length(trim(coalesce(p_staff_note,''))) NOT BETWEEN 5 AND 2000 THEN
    RAISE EXCEPTION 'A staff note of 5 to 2000 characters is required';
  END IF;

  SELECT status INTO v_old_status
  FROM public.driver_service_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver service request not found';
  END IF;

  IF v_old_status = 'ثبت‌شده'
     AND p_new_status = 'در حال بررسی'
     AND v_role IN ('manager','admin','expert') THEN
    UPDATE public.driver_service_requests
    SET status = p_new_status, staff_note = trim(p_staff_note),
        reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    WHERE id = p_request_id;
  ELSIF v_old_status = 'در حال بررسی'
     AND p_new_status IN ('تأیید شد','رد شد')
     AND v_role = 'manager' THEN
    UPDATE public.driver_service_requests
    SET status = p_new_status, staff_note = trim(p_staff_note),
        decided_by = auth.uid(), decided_at = now(), updated_at = now()
    WHERE id = p_request_id;
  ELSE
    RAISE EXCEPTION 'Invalid or unauthorized driver service request transition: % -> %', v_old_status, p_new_status;
  END IF;

  INSERT INTO public.driver_service_request_events(
    request_id, actor_id, old_status, new_status, note
  ) VALUES (p_request_id, auth.uid(), v_old_status, p_new_status, trim(p_staff_note));
END;
$$;

REVOKE ALL ON FUNCTION public.create_driver_service_request(text,text,text,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_driver_service_request(text,text,text,date) TO authenticated;
REVOKE ALL ON FUNCTION public.transition_driver_service_request(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_driver_service_request(uuid,text,text) TO authenticated;
