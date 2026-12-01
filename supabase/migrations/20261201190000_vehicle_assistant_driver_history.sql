-- Preserve the current and historical assistant-driver assignments for each vehicle.
CREATE TABLE IF NOT EXISTS public.vehicle_assistant_drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  driver_name_snapshot text NOT NULL,
  vehicle_plate_snapshot text NOT NULL,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_to timestamptz,
  reason text,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  end_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to IS NULL OR valid_to > valid_from),
  CHECK (reason IS NULL OR char_length(trim(reason)) BETWEEN 1 AND 1000)
);

CREATE UNIQUE INDEX IF NOT EXISTS vehicle_assistant_drivers_one_active_vehicle_idx
  ON public.vehicle_assistant_drivers(vehicle_id) WHERE valid_to IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS vehicle_assistant_drivers_one_active_driver_idx
  ON public.vehicle_assistant_drivers(driver_id) WHERE valid_to IS NULL;
CREATE INDEX IF NOT EXISTS vehicle_assistant_drivers_history_idx
  ON public.vehicle_assistant_drivers(vehicle_id, valid_from DESC);

ALTER TABLE public.vehicle_assistant_drivers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vehicle_assistant_drivers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vehicle_assistant_drivers TO authenticated;

DROP POLICY IF EXISTS vehicle_assistant_drivers_staff_read ON public.vehicle_assistant_drivers;
CREATE POLICY vehicle_assistant_drivers_staff_read
  ON public.vehicle_assistant_drivers FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (public.current_app_role() = 'expert' AND NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
    ))
  );
DROP POLICY IF EXISTS vehicle_assistant_drivers_driver_read_own ON public.vehicle_assistant_drivers;
CREATE POLICY vehicle_assistant_drivers_driver_read_own
  ON public.vehicle_assistant_drivers FOR SELECT TO authenticated
  USING (
    driver_id = public.current_driver_id()
    OR EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = vehicle_id AND v.driver_id = public.current_driver_id()
    )
  );

CREATE OR REPLACE FUNCTION public.assign_vehicle_assistant_driver(
  p_vehicle_id uuid,
  p_driver_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_primary_driver_id uuid;
  v_plate text;
  v_driver_name text;
  v_assignment_id uuid;
BEGIN
  v_role := public.current_app_role();
  IF v_role IS NULL OR v_role NOT IN ('manager','expert','admin') OR (
    v_role = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee)
  ) THEN
    RAISE EXCEPTION 'Only authorized organization staff may assign an assistant driver';
  END IF;
  IF p_vehicle_id IS NULL OR p_driver_id IS NULL THEN
    RAISE EXCEPTION 'Vehicle and assistant driver are required';
  END IF;
  IF p_reason IS NOT NULL AND char_length(trim(p_reason)) > 1000 THEN
    RAISE EXCEPTION 'Assignment reason is too long';
  END IF;

  SELECT v.driver_id, v.plate INTO v_primary_driver_id, v_plate
  FROM public.vehicles v WHERE v.id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle record was not found'; END IF;
  IF v_primary_driver_id = p_driver_id THEN
    RAISE EXCEPTION 'Assistant driver cannot be the primary driver of the same vehicle';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vehicles v WHERE v.driver_id = p_driver_id) THEN
    RAISE EXCEPTION 'Selected driver is already assigned as a primary driver';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vehicle_assistant_drivers a WHERE a.driver_id = p_driver_id AND a.valid_to IS NULL) THEN
    RAISE EXCEPTION 'Selected driver is already an active assistant driver';
  END IF;
  SELECT d.name INTO v_driver_name FROM public.drivers d WHERE d.id = p_driver_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Driver record was not found'; END IF;

  UPDATE public.vehicle_assistant_drivers
    SET valid_to = clock_timestamp(), ended_by = auth.uid()
    WHERE vehicle_id = p_vehicle_id AND valid_to IS NULL;

  INSERT INTO public.vehicle_assistant_drivers
    (vehicle_id, driver_id, driver_name_snapshot, vehicle_plate_snapshot, reason, assigned_by)
  VALUES
    (p_vehicle_id, p_driver_id, v_driver_name, COALESCE(v_plate, ''), NULLIF(trim(p_reason), ''), auth.uid())
  RETURNING id INTO v_assignment_id;
  RETURN v_assignment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_vehicle_assistant_driver(
  p_assignment_id uuid,
  p_end_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_primary_driver_id uuid;
  v_vehicle_id uuid;
  v_updated integer;
  v_is_authorized_staff boolean := false;
BEGIN
  v_role := public.current_app_role();
  v_is_authorized_staff := COALESCE(
    v_role IN ('manager','admin')
    OR (v_role = 'expert' AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
    )),
    false
  );

  IF p_assignment_id IS NULL THEN
    RAISE EXCEPTION 'Assignment is required';
  END IF;
  IF p_end_reason IS NOT NULL AND char_length(trim(p_end_reason)) > 1000 THEN
    RAISE EXCEPTION 'End reason is too long';
  END IF;

  -- Lock the active assignment and its vehicle before checking who may end it.
  SELECT a.vehicle_id, v.driver_id
    INTO v_vehicle_id, v_primary_driver_id
  FROM public.vehicle_assistant_drivers a
  JOIN public.vehicles v ON v.id = a.vehicle_id
  WHERE a.id = p_assignment_id AND a.valid_to IS NULL
  FOR UPDATE OF a, v;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active assistant driver assignment was not found';
  END IF;

  IF NOT v_is_authorized_staff AND (
    public.current_driver_id() IS NULL
    OR public.current_driver_id() <> v_primary_driver_id
  ) THEN
    RAISE EXCEPTION 'Only the primary driver of this vehicle or authorized organization staff may end this assignment';
  END IF;

  UPDATE public.vehicle_assistant_drivers
    SET valid_to = clock_timestamp(),
        ended_by = auth.uid(),
        end_reason = NULLIF(trim(p_end_reason), '')
    WHERE id = p_assignment_id AND valid_to IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Active assistant driver assignment was not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_vehicle_assistant_driver(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_vehicle_assistant_driver(uuid, uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.end_vehicle_assistant_driver(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_vehicle_assistant_driver(uuid, text) TO authenticated;


-- When an assistant driver becomes the primary driver during an ownership transfer,
-- close that assistant assignment in the same transaction. Do not allow the same
-- person to remain an assistant on a different vehicle while becoming a primary driver.
CREATE OR REPLACE FUNCTION public.sync_assistant_driver_on_vehicle_transfer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.vehicle_assistant_drivers a
    WHERE a.driver_id = NEW.new_driver_id
      AND a.vehicle_id <> NEW.vehicle_id
      AND a.valid_to IS NULL
  ) THEN
    RAISE EXCEPTION 'The new primary driver is currently an assistant driver for another vehicle';
  END IF;

  UPDATE public.vehicle_assistant_drivers
  SET valid_to = GREATEST(v_now, valid_from + interval '1 microsecond'),
      ended_by = auth.uid(),
      end_reason = 'تبدیل به راننده اصلی در انتقال مالکیت'
  WHERE vehicle_id = NEW.vehicle_id
    AND driver_id = NEW.new_driver_id
    AND valid_to IS NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vehicle_transfer_sync_assistant_driver ON public.vehicle_ownership_transfers;
CREATE TRIGGER vehicle_transfer_sync_assistant_driver
  BEFORE INSERT ON public.vehicle_ownership_transfers
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_assistant_driver_on_vehicle_transfer();

REVOKE ALL ON FUNCTION public.sync_assistant_driver_on_vehicle_transfer() FROM PUBLIC, anon, authenticated;
