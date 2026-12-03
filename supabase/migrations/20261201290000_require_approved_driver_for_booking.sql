-- Enforce driver approval in the booking RPC itself, not only in the slot-listing policy.
CREATE OR REPLACE FUNCTION public.book_driver_appointment(
  p_slot_id uuid,
  p_driver_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_slot public.driver_appointment_slots%ROWTYPE;
  v_driver_id uuid;
  v_id uuid;
  v_count integer;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'driver' THEN
    RAISE EXCEPTION 'Only an authenticated linked driver may book';
  END IF;

  SELECT public.current_driver_id() INTO v_driver_id;
  IF v_driver_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'driver'
      AND p.is_active = true
      AND p.approval_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Only an active approved linked driver may book';
  END IF;

  IF char_length(coalesce(p_driver_note,'')) > 1000 THEN
    RAISE EXCEPTION 'Note is too long';
  END IF;

  SELECT * INTO v_slot
  FROM public.driver_appointment_slots
  WHERE id = p_slot_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_slot.is_active OR v_slot.starts_at <= now() THEN
    RAISE EXCEPTION 'Appointment slot is unavailable';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.driver_appointments
  WHERE slot_id = p_slot_id
    AND status IN ('در انتظار تأیید','تأیید شد');

  IF v_count >= v_slot.capacity THEN
    RAISE EXCEPTION 'Appointment slot is full';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.driver_appointments
    WHERE driver_id = v_driver_id
      AND status IN ('در انتظار تأیید','تأیید شد')
  ) THEN
    RAISE EXCEPTION 'You already have an active appointment request';
  END IF;

  INSERT INTO public.driver_appointments(slot_id,driver_id,requester_user_id,driver_note)
  VALUES(p_slot_id,v_driver_id,auth.uid(),nullif(btrim(p_driver_note),'')) RETURNING id INTO v_id;

  INSERT INTO public.driver_appointment_events(appointment_id,actor_id,old_status,new_status,note)
  VALUES(v_id,auth.uid(),NULL,'در انتظار تأیید','درخواست نوبت توسط راننده ثبت شد');

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.book_driver_appointment(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.book_driver_appointment(uuid,text) TO authenticated;
