-- TV channel directory managed exclusively by the system administrator.
CREATE TABLE IF NOT EXISTS public.tv_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  url text NOT NULL CHECK (url ~ '^https://'),
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tv_channels ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tv_channels FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tv_channels TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.tv_channels TO authenticated;

DROP POLICY IF EXISTS tv_channels_authenticated_read ON public.tv_channels;
CREATE POLICY tv_channels_authenticated_read ON public.tv_channels
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS tv_channels_admin_insert ON public.tv_channels;
CREATE POLICY tv_channels_admin_insert ON public.tv_channels
  FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS tv_channels_admin_update ON public.tv_channels;
CREATE POLICY tv_channels_admin_update ON public.tv_channels
  FOR UPDATE TO authenticated
  USING (public.current_app_role() = 'admin')
  WITH CHECK (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS tv_channels_admin_delete ON public.tv_channels;
CREATE POLICY tv_channels_admin_delete ON public.tv_channels
  FOR DELETE TO authenticated
  USING (public.current_app_role() = 'admin');

INSERT INTO public.tv_channels (name, url, description)
SELECT 'سپهر صداوسیما', 'https://sepehr.irib.ir/', 'درگاه پخش زنده شبکه‌های تلویزیونی و رادیویی صداوسیما'
WHERE NOT EXISTS (SELECT 1 FROM public.tv_channels WHERE url = 'https://sepehr.irib.ir/');
INSERT INTO public.tv_channels (name, url, description)
SELECT 'تلوبیون', 'https://telewebion.com/', 'انتخاب شبکه‌های سراسری، استانی و آرشیو برنامه‌ها'
WHERE NOT EXISTS (SELECT 1 FROM public.tv_channels WHERE url = 'https://telewebion.com/');
