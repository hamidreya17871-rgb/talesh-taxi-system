-- Appointment slots with row-level capacity locking and audited staff decisions.
CREATE TABLE IF NOT EXISTS public.driver_appointment_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  capacity integer NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 50),
  note text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS driver_appointment_slots_active_time_idx
  ON public.driver_appointment_slots(starts_at) WHERE is_active;

CREATE TABLE IF NOT EXISTS public.driver_appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id uuid NOT NULL REFERENCES public.driver_appointment_slots(id) ON DELETE RESTRICT,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  requester_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'در انتظار تأیید'
    CHECK (status IN ('در انتظار تأیید','تأیید شد','رد شد','لغو شد','انجام شد')),
  driver_note text,
  staff_note text,
  decided_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS driver_appointments_slot_status_idx
  ON public.driver_appointments(slot_id,status);
CREATE INDEX IF NOT EXISTS driver_appointments_driver_created_idx
  ON public.driver_appointments(driver_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.driver_appointment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id uuid NOT NULL REFERENCES public.driver_appointments(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  old_status text,
  new_status text NOT NULL,
  note text NOT NULL CHECK (char_length(btrim(note)) BETWEEN 2 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS driver_appointment_events_appointment_idx
  ON public.driver_appointment_events(appointment_id,created_at DESC);

ALTER TABLE public.driver_appointment_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_appointment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_appointment_slots, public.driver_appointments, public.driver_appointment_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.driver_appointment_slots, public.driver_appointments, public.driver_appointment_events TO authenticated;

DROP POLICY IF EXISTS driver_appointment_slots_read ON public.driver_appointment_slots;
CREATE POLICY driver_appointment_slots_read ON public.driver_appointment_slots FOR SELECT TO authenticated
USING (
  (is_active AND starts_at > now() - interval '1 day'
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=(SELECT auth.uid())
      AND p.role='driver' AND p.is_active AND p.approval_status='approved'))
  OR public.current_app_role() IN ('manager','admin')
  OR (public.current_app_role()='expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id=(SELECT auth.uid())
      AND p.is_active AND p.approval_status='approved' AND NOT COALESCE(p.is_disciplinary_committee,false)
  ))
);

DROP POLICY IF EXISTS driver_appointments_read ON public.driver_appointments;
CREATE POLICY driver_appointments_read ON public.driver_appointments FOR SELECT TO authenticated
USING (
  driver_id=public.current_driver_id()
  OR public.current_app_role() IN ('manager','admin')
  OR (public.current_app_role()='expert' AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id=(SELECT auth.uid())
      AND p.is_active AND p.approval_status='approved' AND NOT COALESCE(p.is_disciplinary_committee,false)
  ))
);

DROP POLICY IF EXISTS driver_appointment_events_read ON public.driver_appointment_events;
CREATE POLICY driver_appointment_events_read ON public.driver_appointment_events FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.driver_appointments a WHERE a.id=appointment_id
    AND (a.driver_id=public.current_driver_id()
      OR public.current_app_role() IN ('manager','admin')
      OR (public.current_app_role()='expert' AND EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.user_id=(SELECT auth.uid())
          AND p.is_active AND p.approval_status='approved' AND NOT COALESCE(p.is_disciplinary_committee,false)
      )))
));

CREATE OR REPLACE FUNCTION public.create_driver_appointment_slot(
  p_starts_at timestamptz,p_ends_at timestamptz,p_capacity integer DEFAULT 1,p_note text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_role text; v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  v_role:=public.current_app_role();
  IF v_role NOT IN ('manager','admin','expert') OR (v_role='expert' AND NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id=(SELECT auth.uid())
      AND p.is_active AND p.approval_status='approved' AND NOT COALESCE(p.is_disciplinary_committee,false)
  )) THEN RAISE EXCEPTION 'Not authorized to create appointment slots'; END IF;
  IF p_starts_at<=now() OR p_ends_at<=p_starts_at OR p_ends_at-p_starts_at>interval '4 hours'
     OR p_capacity NOT BETWEEN 1 AND 50 OR char_length(coalesce(p_note,''))>500 THEN
    RAISE EXCEPTION 'Invalid appointment slot details'; END IF;
  INSERT INTO public.driver_appointment_slots(starts_at,ends_at,capacity,note,created_by)
  VALUES(p_starts_at,p_ends_at,p_capacity,nullif(btrim(p_note),''),auth.uid()) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.book_driver_appointment(p_slot_id uuid,p_driver_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_slot public.driver_appointment_slots%ROWTYPE; v_id uuid; v_count integer;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'driver'
     OR public.current_driver_id() IS NULL THEN RAISE EXCEPTION 'Only an authenticated linked driver may book'; END IF;
  IF char_length(coalesce(p_driver_note,''))>1000 THEN RAISE EXCEPTION 'Note is too long'; END IF;
  SELECT * INTO v_slot FROM public.driver_appointment_slots WHERE id=p_slot_id FOR UPDATE;
  IF NOT FOUND OR NOT v_slot.is_active OR v_slot.starts_at<=now() THEN RAISE EXCEPTION 'Appointment slot is unavailable'; END IF;
  SELECT count(*) INTO v_count FROM public.driver_appointments
    WHERE slot_id=p_slot_id AND status IN ('در انتظار تأیید','تأیید شد');
  IF v_count>=v_slot.capacity THEN RAISE EXCEPTION 'Appointment slot is full'; END IF;
  IF EXISTS (SELECT 1 FROM public.driver_appointments WHERE driver_id=public.current_driver_id()
      AND status IN ('در انتظار تأیید','تأیید شد') AND slot_id=p_slot_id) THEN
    RAISE EXCEPTION 'You have already requested this appointment slot'; END IF;
  INSERT INTO public.driver_appointments(slot_id,driver_id,requester_user_id,driver_note)
    VALUES(p_slot_id,public.current_driver_id(),auth.uid(),nullif(btrim(p_driver_note),'')) RETURNING id INTO v_id;
  INSERT INTO public.driver_appointment_events(appointment_id,actor_id,old_status,new_status,note)
    VALUES(v_id,auth.uid(),NULL,'در انتظار تأیید','درخواست نوبت توسط راننده ثبت شد');
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.transition_driver_appointment(
  p_appointment_id uuid,p_new_status text,p_staff_note text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_role text; v_old text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  v_role:=public.current_app_role();
  IF v_role NOT IN ('manager','admin','expert') OR (v_role='expert' AND NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id=(SELECT auth.uid())
      AND p.is_active AND p.approval_status='approved' AND NOT COALESCE(p.is_disciplinary_committee,false)
  )) THEN RAISE EXCEPTION 'Not authorized to process appointments'; END IF;
  IF char_length(btrim(coalesce(p_staff_note,''))) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'A reasoned staff note is required'; END IF;
  SELECT status INTO v_old FROM public.driver_appointments WHERE id=p_appointment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Appointment not found'; END IF;
  IF v_old='در انتظار تأیید' AND p_new_status IN ('تأیید شد','رد شد') THEN
    UPDATE public.driver_appointments SET status=p_new_status,staff_note=btrim(p_staff_note),
      decided_by=auth.uid(),decided_at=now(),updated_at=now() WHERE id=p_appointment_id;
  ELSIF v_old='تأیید شد' AND p_new_status IN ('لغو شد','انجام شد')
      AND v_role IN ('manager','admin') THEN
    UPDATE public.driver_appointments SET status=p_new_status,staff_note=btrim(p_staff_note),
      decided_by=auth.uid(),decided_at=now(),updated_at=now() WHERE id=p_appointment_id;
  ELSE RAISE EXCEPTION 'Invalid appointment status transition'; END IF;
  INSERT INTO public.driver_appointment_events(appointment_id,actor_id,old_status,new_status,note)
    VALUES(p_appointment_id,auth.uid(),v_old,p_new_status,btrim(p_staff_note));
END $$;

REVOKE ALL ON FUNCTION public.create_driver_appointment_slot(timestamptz,timestamptz,integer,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.book_driver_appointment(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.transition_driver_appointment(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_driver_appointment_slot(timestamptz,timestamptz,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.book_driver_appointment(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_driver_appointment(uuid,text,text) TO authenticated;
