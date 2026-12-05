-- Safe, additive repair for taxi-line assignment visibility and driver route synchronization.
-- Existing driver, vehicle, station, assignment, letter, and attachment rows are preserved.

-- Experts may read driver names and create/update only line assignments.
-- Existing staff_select_drivers and system_admin_read_drivers policies already
-- grant driver-name reads to managers, eligible experts, and system admins.
DROP POLICY IF EXISTS taxi_lines_admin_read_drivers ON public.drivers;

DROP POLICY IF EXISTS driver_line_assignments_read_scope ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_read_scope
ON public.driver_line_assignments FOR SELECT TO authenticated
USING ((public.current_app_role() IN ('admin', 'manager') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee = true))) OR driver_id = public.current_driver_id());

DROP POLICY IF EXISTS driver_line_assignments_staff_insert ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_staff_insert
ON public.driver_line_assignments FOR INSERT TO authenticated
WITH CHECK (public.current_app_role() IN ('admin', 'manager') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee = true)));

DROP POLICY IF EXISTS driver_line_assignments_staff_update ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_staff_update
ON public.driver_line_assignments FOR UPDATE TO authenticated
USING (public.current_app_role() IN ('admin', 'manager') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee = true)))
WITH CHECK (public.current_app_role() IN ('admin', 'manager') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_disciplinary_committee = true)));

-- The citizen view exposes only public station fields; keeping it owner-executed
-- prevents base-table RLS from accidentally hiding other active lines from citizens.
ALTER VIEW public.citizen_taxi_stations SET (security_invoker = false);

-- Keep the legacy drivers.route field synchronized with all active line assignments.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.sync_driver_route_from_assignments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_driver_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_driver_id := OLD.driver_id;
  ELSE
    v_driver_id := NEW.driver_id;
  END IF;

  UPDATE public.drivers d
  SET route = (
    SELECT string_agg(l.name, '، ' ORDER BY l.name)
    FROM public.driver_line_assignments a
    JOIN public.taxi_lines l ON l.id = a.line_id
    WHERE a.driver_id = v_driver_id AND a.is_active = true
  )
  WHERE d.id = v_driver_id;

  IF TG_OP = 'UPDATE' AND OLD.driver_id IS DISTINCT FROM NEW.driver_id THEN
    UPDATE public.drivers d
    SET route = (
      SELECT string_agg(l.name, '، ' ORDER BY l.name)
      FROM public.driver_line_assignments a
      JOIN public.taxi_lines l ON l.id = a.line_id
      WHERE a.driver_id = OLD.driver_id AND a.is_active = true
    )
    WHERE d.id = OLD.driver_id;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_driver_route_after_assignment_change ON public.driver_line_assignments;
CREATE TRIGGER sync_driver_route_after_assignment_change
AFTER INSERT OR UPDATE OR DELETE ON public.driver_line_assignments
FOR EACH ROW EXECUTE FUNCTION private.sync_driver_route_from_assignments();
REVOKE ALL ON FUNCTION private.sync_driver_route_from_assignments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.sync_driver_route_from_assignments() TO authenticated;

CREATE OR REPLACE FUNCTION private.sync_driver_routes_after_line_rename()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.drivers d
  SET route = (
    SELECT string_agg(l.name, '، ' ORDER BY l.name)
    FROM public.driver_line_assignments a
    JOIN public.taxi_lines l ON l.id = a.line_id
    WHERE a.driver_id = d.id AND a.is_active = true
  )
  WHERE d.id IN (
    SELECT a.driver_id FROM public.driver_line_assignments a
    WHERE a.line_id = NEW.id AND a.is_active = true
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_driver_routes_after_line_rename ON public.taxi_lines;
CREATE TRIGGER sync_driver_routes_after_line_rename
AFTER UPDATE OF name ON public.taxi_lines
FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name)
EXECUTE FUNCTION private.sync_driver_routes_after_line_rename();
REVOKE ALL ON FUNCTION private.sync_driver_routes_after_line_rename() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.sync_driver_routes_after_line_rename() TO authenticated;

-- Backfill the route display for drivers who already have active assignments.
UPDATE public.drivers d
SET route = (
  SELECT string_agg(l.name, '، ' ORDER BY l.name)
  FROM public.driver_line_assignments a
  JOIN public.taxi_lines l ON l.id = a.line_id
  WHERE a.driver_id = d.id AND a.is_active = true
)
WHERE EXISTS (
  SELECT 1 FROM public.driver_line_assignments a
  WHERE a.driver_id = d.id AND a.is_active = true
);
