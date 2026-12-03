-- Preserve every driver/vehicle assignment to a taxi line as dated history.
CREATE TABLE IF NOT EXISTS public.taxi_line_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  line_id uuid NOT NULL REFERENCES public.taxi_lines(id) ON DELETE RESTRICT,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_to timestamptz,
  reason text,
  driver_name_snapshot text NOT NULL,
  vehicle_plate_snapshot text NOT NULL,
  vehicle_model_snapshot text,
  line_code_snapshot text NOT NULL,
  line_name_snapshot text NOT NULL,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to IS NULL OR valid_to > valid_from),
  CHECK (reason IS NULL OR char_length(trim(reason)) BETWEEN 1 AND 1000)
);

CREATE UNIQUE INDEX IF NOT EXISTS taxi_line_assignments_one_active_driver_idx
  ON public.taxi_line_assignments(driver_id) WHERE valid_to IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS taxi_line_assignments_one_active_vehicle_idx
  ON public.taxi_line_assignments(vehicle_id) WHERE valid_to IS NULL;
CREATE INDEX IF NOT EXISTS taxi_line_assignments_line_history_idx
  ON public.taxi_line_assignments(line_id, valid_from DESC);
CREATE INDEX IF NOT EXISTS taxi_line_assignments_driver_history_idx
  ON public.taxi_line_assignments(driver_id, valid_from DESC);
CREATE INDEX IF NOT EXISTS taxi_line_assignments_vehicle_history_idx
  ON public.taxi_line_assignments(vehicle_id, valid_from DESC);

ALTER TABLE public.taxi_line_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.taxi_line_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.taxi_line_assignments TO authenticated;

DROP POLICY IF EXISTS taxi_line_assignments_staff_read ON public.taxi_line_assignments;
CREATE POLICY taxi_line_assignments_staff_read ON public.taxi_line_assignments
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (public.current_app_role() = 'expert' AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND COALESCE(p.is_disciplinary_committee, false) = true
    ))
  );
DROP POLICY IF EXISTS taxi_line_assignments_driver_read_own ON public.taxi_line_assignments;
CREATE POLICY taxi_line_assignments_driver_read_own ON public.taxi_line_assignments
  FOR SELECT TO authenticated
  USING (driver_id = public.current_driver_id());

CREATE OR REPLACE FUNCTION public.assign_vehicle_to_taxi_line(
  p_driver_id uuid,
  p_vehicle_id uuid,
  p_line_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_role text;
  v_driver_name text;
  v_vehicle_plate text;
  v_vehicle_model text;
  v_vehicle_driver_id uuid;
  v_line_code text;
  v_line_name text;
  v_assignment_id uuid;
  v_now timestamptz := clock_timestamp();
BEGIN
  v_role := public.current_app_role();
  IF v_role IS NULL OR v_role NOT IN ('manager','expert','admin') OR (
    v_role = 'expert' AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND COALESCE(p.is_disciplinary_committee, false) = true
    )
  ) THEN
    RAISE EXCEPTION 'Only authorized non-committee organization staff may assign vehicles to taxi lines';
  END IF;
  IF p_driver_id IS NULL OR p_vehicle_id IS NULL OR p_line_id IS NULL THEN
    RAISE EXCEPTION 'Driver, vehicle and taxi line are required';
  END IF;
  IF p_reason IS NOT NULL AND char_length(trim(p_reason)) > 1000 THEN
    RAISE EXCEPTION 'Assignment reason is too long';
  END IF;

  SELECT d.name INTO v_driver_name
  FROM public.drivers AS d
  WHERE d.id = p_driver_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Driver record was not found'; END IF;

  SELECT v.plate, v.model, v.driver_id
    INTO v_vehicle_plate, v_vehicle_model, v_vehicle_driver_id
  FROM public.vehicles AS v WHERE v.id = p_vehicle_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle record was not found'; END IF;
  IF v_vehicle_driver_id IS DISTINCT FROM p_driver_id THEN
    RAISE EXCEPTION 'The selected driver is not the current driver of this vehicle; record the ownership transfer first';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.vehicles v
    WHERE v.driver_id = p_driver_id AND v.id <> p_vehicle_id
  ) THEN
    RAISE EXCEPTION 'The selected driver is already linked to another vehicle; resolve the ownership record first';
  END IF;

  SELECT l.code, l.name INTO v_line_code, v_line_name
  FROM public.taxi_lines AS l WHERE l.id = p_line_id AND l.is_active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Taxi line is not active or was not found'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.taxi_line_assignments AS a
    WHERE (a.driver_id = p_driver_id OR a.vehicle_id = p_vehicle_id)
      AND a.valid_to IS NULL
      AND a.valid_from >= v_now
  ) THEN
    RAISE EXCEPTION 'A current assignment has an invalid start time';
  END IF;

  UPDATE public.taxi_line_assignments
  SET valid_to = v_now
  WHERE (driver_id = p_driver_id OR vehicle_id = p_vehicle_id)
    AND valid_to IS NULL;

  -- Vehicle ownership is changed only by record_vehicle_ownership_transfer().
  -- This RPC records route assignment history without mutating ownership.

  INSERT INTO public.taxi_line_assignments
    (driver_id, vehicle_id, line_id, valid_from, reason, driver_name_snapshot, vehicle_plate_snapshot, vehicle_model_snapshot, line_code_snapshot, line_name_snapshot, assigned_by)
  VALUES
    (p_driver_id, p_vehicle_id, p_line_id, v_now, NULLIF(trim(p_reason), ''), v_driver_name, v_vehicle_plate, v_vehicle_model, v_line_code, v_line_name, auth.uid())
  RETURNING id INTO v_assignment_id;

  RETURN v_assignment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_vehicle_to_taxi_line(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_vehicle_to_taxi_line(uuid, uuid, uuid, text) TO authenticated;
