-- Managed taxi routes and their ordered stations.
CREATE TABLE IF NOT EXISTS public.taxi_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) BETWEEN 1 AND 20),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  origin text NOT NULL CHECK (char_length(trim(origin)) BETWEEN 2 AND 160),
  destination text NOT NULL CHECK (char_length(trim(destination)) BETWEEN 2 AND 160),
  operating_type text NOT NULL DEFAULT 'خطی' CHECK (operating_type IN ('خطی','گردشی','ویژه')),
  capacity integer CHECK (capacity IS NULL OR capacity >= 0),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.taxi_line_stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  line_id uuid NOT NULL REFERENCES public.taxi_lines(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 160),
  sequence_no integer NOT NULL CHECK (sequence_no > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(line_id, sequence_no),
  UNIQUE(line_id, name)
);
CREATE INDEX IF NOT EXISTS taxi_line_stations_line_order_idx
  ON public.taxi_line_stations(line_id, sequence_no);
ALTER TABLE public.taxi_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.taxi_line_stations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.taxi_lines, public.taxi_line_stations FROM PUBLIC, anon;
GRANT SELECT ON public.taxi_lines, public.taxi_line_stations TO authenticated;
GRANT INSERT, UPDATE ON public.taxi_lines, public.taxi_line_stations TO authenticated;
DROP POLICY IF EXISTS taxi_lines_read_active ON public.taxi_lines;
CREATE POLICY taxi_lines_read_active ON public.taxi_lines
  FOR SELECT TO authenticated USING (is_active OR (public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true))));
DROP POLICY IF EXISTS taxi_lines_staff_insert ON public.taxi_lines;
CREATE POLICY taxi_lines_staff_insert ON public.taxi_lines
  FOR INSERT TO authenticated WITH CHECK ((public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true))));
DROP POLICY IF EXISTS taxi_lines_staff_update ON public.taxi_lines;
CREATE POLICY taxi_lines_staff_update ON public.taxi_lines
  FOR UPDATE TO authenticated USING ((public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true))))
  WITH CHECK ((public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true))));
DROP POLICY IF EXISTS taxi_line_stations_read ON public.taxi_line_stations;
CREATE POLICY taxi_line_stations_read ON public.taxi_line_stations
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.taxi_lines l WHERE l.id = line_id AND (l.is_active OR (public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true)))))
  );
DROP POLICY IF EXISTS taxi_line_stations_staff_insert ON public.taxi_line_stations;
CREATE POLICY taxi_line_stations_staff_insert ON public.taxi_line_stations
  FOR INSERT TO authenticated WITH CHECK ((public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true))));
DROP POLICY IF EXISTS taxi_line_stations_staff_update ON public.taxi_line_stations;
CREATE POLICY taxi_line_stations_staff_update ON public.taxi_line_stations
  FOR UPDATE TO authenticated USING ((public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true))))
  WITH CHECK ((public.current_app_role() IN ('manager','admin') OR (public.current_app_role() = 'expert' AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND COALESCE(p.is_disciplinary_committee, false) = true))));
