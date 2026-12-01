-- Immutable vehicle ownership/driver transfer history. The vehicle remains in place;
-- only its current driver link changes, while every prior owner snapshot is retained.
CREATE TABLE IF NOT EXISTS public.vehicle_ownership_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  previous_driver_id uuid REFERENCES public.drivers(id) ON DELETE SET NULL,
  new_driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  vehicle_plate_snapshot text NOT NULL,
  vehicle_model_snapshot text,
  previous_driver_name_snapshot text,
  new_driver_name_snapshot text NOT NULL,
  effective_on date NOT NULL,
  document_reference text,
  reason text,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (document_reference IS NULL OR char_length(trim(document_reference)) BETWEEN 1 AND 100),
  CHECK (reason IS NULL OR char_length(trim(reason)) BETWEEN 1 AND 1000),
  CHECK (previous_driver_id IS NULL OR previous_driver_id <> new_driver_id)
);

CREATE INDEX IF NOT EXISTS vehicle_ownership_transfers_vehicle_history_idx
  ON public.vehicle_ownership_transfers(vehicle_id, effective_on DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS vehicle_ownership_transfers_new_driver_history_idx
  ON public.vehicle_ownership_transfers(new_driver_id, effective_on DESC);

ALTER TABLE public.vehicle_ownership_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vehicle_ownership_transfers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vehicle_ownership_transfers TO authenticated;

DROP POLICY IF EXISTS vehicle_ownership_transfers_staff_read ON public.vehicle_ownership_transfers;
CREATE POLICY vehicle_ownership_transfers_staff_read
  ON public.vehicle_ownership_transfers FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (public.current_app_role() = 'expert' AND NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee
    ))
  );

CREATE OR REPLACE FUNCTION public.record_vehicle_ownership_transfer(
  p_vehicle_id uuid,
  p_new_driver_id uuid,
  p_effective_on date,
  p_document_reference text DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_vehicle_plate text;
  v_vehicle_model text;
  v_previous_driver_id uuid;
  v_previous_driver_name text;
  v_new_driver_name text;
  v_transfer_id uuid;
  v_now timestamptz := clock_timestamp();
BEGIN
  v_role := public.current_app_role();
  IF v_role IS NULL OR v_role NOT IN ('manager','expert','admin') OR (
    v_role = 'expert' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee)
  ) THEN
    RAISE EXCEPTION 'Only authorized organization staff may record vehicle transfers';
  END IF;
  IF p_vehicle_id IS NULL OR p_new_driver_id IS NULL OR p_effective_on IS NULL THEN
    RAISE EXCEPTION 'Vehicle, new driver and transfer date are required';
  END IF;
  IF p_document_reference IS NOT NULL AND char_length(trim(p_document_reference)) > 100 THEN
    RAISE EXCEPTION 'Document reference is too long';
  END IF;
  IF p_reason IS NOT NULL AND char_length(trim(p_reason)) > 1000 THEN
    RAISE EXCEPTION 'Transfer reason is too long';
  END IF;

  SELECT v.plate, v.model, v.driver_id, v.driver_name
    INTO v_vehicle_plate, v_vehicle_model, v_previous_driver_id, v_previous_driver_name
  FROM public.vehicles AS v
  WHERE v.id = p_vehicle_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle record was not found'; END IF;

  SELECT d.name INTO v_new_driver_name
  FROM public.drivers AS d
  WHERE d.id = p_new_driver_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'New driver record was not found'; END IF;
  IF v_previous_driver_id = p_new_driver_id THEN
    RAISE EXCEPTION 'The selected driver is already linked to this vehicle';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vehicles v WHERE v.driver_id = p_new_driver_id AND v.id <> p_vehicle_id) THEN
    RAISE EXCEPTION 'The selected driver is already linked to another vehicle';
  END IF;
  IF EXISTS (SELECT 1 FROM public.taxi_line_assignments a WHERE a.driver_id = p_new_driver_id AND a.vehicle_id <> p_vehicle_id AND a.valid_to IS NULL) THEN
    RAISE EXCEPTION 'The selected driver already has an active taxi line assignment';
  END IF;

  IF v_previous_driver_id IS NOT NULL AND v_previous_driver_name IS NULL THEN
    SELECT d.name INTO v_previous_driver_name FROM public.drivers AS d WHERE d.id = v_previous_driver_id;
  END IF;

  -- Close any route assignment tied to the vehicle or outgoing driver.
  UPDATE public.taxi_line_assignments
  SET valid_to = GREATEST(v_now, valid_from + interval '1 microsecond')
  WHERE vehicle_id = p_vehicle_id AND valid_to IS NULL;

  UPDATE public.vehicles
  SET driver_id = p_new_driver_id, driver_name = v_new_driver_name
  WHERE id = p_vehicle_id;

  INSERT INTO public.vehicle_ownership_transfers (
    vehicle_id, previous_driver_id, new_driver_id,
    vehicle_plate_snapshot, vehicle_model_snapshot,
    previous_driver_name_snapshot, new_driver_name_snapshot,
    effective_on, document_reference, reason, recorded_by
  ) VALUES (
    p_vehicle_id, v_previous_driver_id, p_new_driver_id,
    v_vehicle_plate, v_vehicle_model,
    v_previous_driver_name, v_new_driver_name,
    p_effective_on, NULLIF(trim(p_document_reference), ''),
    NULLIF(trim(p_reason), ''), auth.uid()
  ) RETURNING id INTO v_transfer_id;

  RETURN v_transfer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_vehicle_ownership_transfer(uuid, uuid, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_vehicle_ownership_transfer(uuid, uuid, date, text, text) TO authenticated;
